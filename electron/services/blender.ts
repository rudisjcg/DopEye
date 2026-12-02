import { app } from 'electron';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type {
  BlenderExecResult,
  BlenderMcpConfig,
  BlenderMcpStatus,
  BlenderSceneObject,
  BlenderSceneSummary,
} from '@shared/types';
import { readEncryptedJson, writeEncryptedJson } from '../security/vault';
import { findBinary, nowIso, runCommandCapture } from '../providers/base';

const DEFAULT_CONFIG: BlenderMcpConfig = {
  enabled: false,
  host: '127.0.0.1',
  port: 9876,
  mcpCommand: 'uvx',
  mcpArgs: ['blender-mcp'],
  autoExecuteBlocks: true,
};

const DOP_BLENDER_ADDON_PY = `bl_info = {
    "name": "DopEyes Blender MCP Bridge",
    "author": "DopEyes",
    "version": (1, 0, 0),
    "blender": (3, 6, 0),
    "location": "View3D > Sidebar > DopEyes MCP",
    "description": "Local TCP JSON tunnel compatible with blender-mcp & DopEyes AI agents (port 9876)",
    "category": "Interface",
}

import bpy
import io
import json
import queue
import socket
import threading
import traceback
from contextlib import redirect_stdout

_server_socket = None
_server_thread = None
_running = False
_cmd_queue = queue.Queue()


def _get_scene_info():
    scene = bpy.context.scene
    objs = []
    for obj in scene.objects[:60]:
        objs.append({
            "name": obj.name,
            "type": obj.type,
            "location": [round(v, 3) for v in obj.location],
        })
    active = bpy.context.view_layer.objects.active
    return {
        "name": scene.name,
        "object_count": len(scene.objects),
        "objects": objs,
        "materials_count": len(bpy.data.materials),
        "active_object": active.name if active else None,
    }


def _execute_code(code):
    buf = io.StringIO()
    ns = {"bpy": bpy}
    with redirect_stdout(buf):
        exec(code, ns)
    return {"executed": True, "result": buf.getvalue()}


def _handle_command_on_main_thread(payload):
    cmd_type = payload.get("type")
    params = payload.get("params") or {}
    try:
        if cmd_type == "get_scene_info":
            return {"status": "success", "result": _get_scene_info()}
        if cmd_type in ("execute_code", "execute_blender_code"):
            code = params.get("code", "")
            return {"status": "success", "result": _execute_code(code)}
        return {"status": "error", "message": f"Unknown command: {cmd_type}"}
    except Exception as exc:
        return {"status": "error", "message": f"{exc}\\n{traceback.format_exc()}"}


def _process_queue():
    while not _cmd_queue.empty():
        payload, resp_q = _cmd_queue.get_nowait()
        resp = _handle_command_on_main_thread(payload)
        resp_q.put(resp)
    return 0.05 if _running else None


def _client_worker(conn):
    try:
        conn.settimeout(5.0)
        chunks = []
        while True:
            data = conn.recv(65536)
            if not data:
                break
            chunks.append(data)
            try:
                payload = json.loads(b"".join(chunks).decode("utf-8"))
                break
            except json.JSONDecodeError:
                continue
        if not chunks:
            return
        payload = json.loads(b"".join(chunks).decode("utf-8"))
        resp_q = queue.Queue()
        _cmd_queue.put((payload, resp_q))
        resp = resp_q.get(timeout=25.0)
        conn.sendall(json.dumps(resp).encode("utf-8"))
    except Exception as exc:
        try:
            conn.sendall(json.dumps({"status": "error", "message": str(exc)}).encode("utf-8"))
        except Exception:
            pass
    finally:
        try:
            conn.close()
        except Exception:
            pass


def _server_loop(host, port):
    global _server_socket, _running
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.bind((host, port))
    sock.listen(5)
    sock.settimeout(1.0)
    _server_socket = sock
    while _running:
        try:
            conn, _ = sock.accept()
            threading.Thread(target=_client_worker, args=(conn,), daemon=True).start()
        except socket.timeout:
            continue
        except OSError:
            break
    try:
        sock.close()
    except Exception:
        pass


def start_server(host="127.0.0.1", port=9876):
    global _running, _server_thread
    if _running:
        return
    _running = True
    _server_thread = threading.Thread(target=_server_loop, args=(host, port), daemon=True)
    _server_thread.start()
    bpy.app.timers.register(_process_queue, persistent=True)


def stop_server():
    global _running, _server_socket
    _running = False
    if _server_socket:
        try:
            _server_socket.close()
        except Exception:
            pass
        _server_socket = None


class DOPEYES_OT_StartServer(bpy.types.Operator):
    bl_idname = "dopeyes.start_mcp_server"
    bl_label = "Iniciar Túnel MCP"

    def execute(self, context):
        start_server("127.0.0.1", context.scene.dopeyes_mcp_port)
        self.report({"INFO"}, f"DopEyes MCP activo en 127.0.0.1:{context.scene.dopeyes_mcp_port}")
        return {"FINISHED"}


class DOPEYES_OT_StopServer(bpy.types.Operator):
    bl_idname = "dopeyes.stop_mcp_server"
    bl_label = "Detener Túnel MCP"

    def execute(self, context):
        stop_server()
        self.report({"INFO"}, "DopEyes MCP detenido")
        return {"FINISHED"}


class DOPEYES_PT_McpPanel(bpy.types.Panel):
    bl_label = "DopEyes MCP"
    bl_idname = "DOPEYES_PT_mcp_panel"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "DopEyes MCP"

    def draw(self, context):
        layout = self.layout
        layout.prop(context.scene, "dopeyes_mcp_port", text="Puerto")
        if _running:
            layout.label(text="Estado: Conectado (escuchando)", icon="CHECKMARK")
            layout.operator("dopeyes.stop_mcp_server", icon="PAUSE")
        else:
            layout.label(text="Estado: Detenido", icon="X")
            layout.operator("dopeyes.start_mcp_server", icon="PLAY")


def register():
    bpy.types.Scene.dopeyes_mcp_port = bpy.props.IntProperty(name="Port", default=9876, min=1024, max=65535)
    bpy.utils.register_class(DOPEYES_OT_StartServer)
    bpy.utils.register_class(DOPEYES_OT_StopServer)
    bpy.utils.register_class(DOPEYES_PT_McpPanel)


def unregister():
    stop_server()
    bpy.utils.unregister_class(DOPEYES_PT_McpPanel)
    bpy.utils.unregister_class(DOPEYES_OT_StopServer)
    bpy.utils.unregister_class(DOPEYES_OT_StartServer)
    del bpy.types.Scene.dopeyes_mcp_port


if __name__ == "__main__":
    register()
`;

function parseSceneSummary(rawResult: unknown): BlenderSceneSummary {
  if (typeof rawResult === 'string') {
    try {
      const parsed = JSON.parse(rawResult) as Record<string, unknown>;
      return parseSceneSummary(parsed);
    } catch {
      return {
        objectCount: 0,
        objects: [],
        raw: rawResult.slice(0, 800),
      };
    }
  }

  if (rawResult && typeof rawResult === 'object') {
    const rec = rawResult as Record<string, unknown>;
    const rawObjects = Array.isArray(rec.objects) ? rec.objects : [];
    const objects: BlenderSceneObject[] = rawObjects.slice(0, 40).map((o) => {
      if (typeof o === 'string') return { name: o };
      const obj = o as Record<string, unknown>;
      return {
        name: String(obj.name ?? 'Object'),
        type: obj.type ? String(obj.type) : undefined,
        location: Array.isArray(obj.location)
          ? obj.location.slice(0, 3).map((n) => Number(n))
          : undefined,
      };
    });
    const objectCount =
      typeof rec.object_count === 'number'
        ? rec.object_count
        : typeof rec.objectCount === 'number'
          ? rec.objectCount
          : objects.length;

    return {
      name: rec.name ? String(rec.name) : undefined,
      objectCount,
      objects,
      materialsCount:
        typeof rec.materials_count === 'number'
          ? rec.materials_count
          : typeof rec.materialsCount === 'number'
            ? rec.materialsCount
            : undefined,
      activeObject: rec.active_object
        ? String(rec.active_object)
        : rec.activeObject
          ? String(rec.activeObject)
          : undefined,
    };
  }

  return { objectCount: 0, objects: [] };
}

export class BlenderMcpService {
  private configPath: string;
  private legacyConfigPath: string;
  private mcpConfigPath: string;
  private addonDir: string;
  private config: BlenderMcpConfig;
  private lastStatus: BlenderMcpStatus;

  constructor() {
    const userData = app.getPath('userData');
    fs.mkdirSync(userData, { recursive: true });
    this.configPath = path.join(userData, 'blender-mcp.enc.json');
    this.legacyConfigPath = path.join(userData, 'blender-mcp.json');
    this.mcpConfigPath = path.join(userData, 'blender-mcp-config.json');
    this.addonDir = path.join(userData, 'blender-addon');
    fs.mkdirSync(this.addonDir, { recursive: true });
    this.config = this.loadConfig();
    this.writeMcpConfigFile();
    this.lastStatus = {
      ...this.config,
      connected: false,
      uvxInstalled: false,
      mcpConfigPath: this.mcpConfigPath,
      checkedAt: nowIso(),
    };
  }

  private loadConfig(): BlenderMcpConfig {
    try {
      const { data, migrated } = readEncryptedJson<Partial<BlenderMcpConfig>>(
        this.configPath,
        this.legacyConfigPath
      );
      if (!data) return { ...DEFAULT_CONFIG };
      const merged: BlenderMcpConfig = {
        enabled: Boolean(data.enabled),
        host: typeof data.host === 'string' && data.host.trim() ? data.host.trim() : DEFAULT_CONFIG.host,
        port:
          typeof data.port === 'number' && data.port >= 1024 && data.port <= 65535
            ? data.port
            : DEFAULT_CONFIG.port,
        mcpCommand:
          typeof data.mcpCommand === 'string' && data.mcpCommand.trim()
            ? data.mcpCommand.trim()
            : DEFAULT_CONFIG.mcpCommand,
        mcpArgs:
          Array.isArray(data.mcpArgs) && data.mcpArgs.length > 0
            ? data.mcpArgs.map(String)
            : [...DEFAULT_CONFIG.mcpArgs],
        autoExecuteBlocks: data.autoExecuteBlocks ?? true,
      };
      if (migrated) {
        writeEncryptedJson(this.configPath, merged, this.legacyConfigPath);
      }
      return merged;
    } catch {
      return { ...DEFAULT_CONFIG };
    }
  }

  private saveConfig(): void {
    writeEncryptedJson(this.configPath, this.config, this.legacyConfigPath);
    this.writeMcpConfigFile();
  }

  private writeMcpConfigFile(): void {
    const payload = {
      mcpServers: {
        blender: {
          command: this.config.mcpCommand,
          args: this.config.mcpArgs,
          env: {
            BLENDER_HOST: this.config.host,
            BLENDER_PORT: String(this.config.port),
          },
        },
      },
    };
    try {
      fs.writeFileSync(this.mcpConfigPath, JSON.stringify(payload, null, 2), 'utf-8');
    } catch {
      // ignore write error
    }
  }

  public getConfig(): BlenderMcpConfig {
    return { ...this.config };
  }

  public getMcpConfigPath(): string {
    this.writeMcpConfigFile();
    return this.mcpConfigPath;
  }

  public getCachedStatus(): BlenderMcpStatus {
    return { ...this.lastStatus, ...this.config, mcpConfigPath: this.mcpConfigPath };
  }

  public async updateConfig(partial: Partial<BlenderMcpConfig>): Promise<BlenderMcpStatus> {
    this.config = {
      ...this.config,
      ...partial,
      host: (partial.host ?? this.config.host).trim() || DEFAULT_CONFIG.host,
      port:
        typeof partial.port === 'number' && partial.port >= 1024 && partial.port <= 65535
          ? Math.round(partial.port)
          : this.config.port,
      mcpCommand: (partial.mcpCommand ?? this.config.mcpCommand).trim() || DEFAULT_CONFIG.mcpCommand,
      mcpArgs:
        Array.isArray(partial.mcpArgs) && partial.mcpArgs.length > 0
          ? partial.mcpArgs.map((a) => String(a).trim()).filter(Boolean)
          : this.config.mcpArgs,
    };
    this.saveConfig();
    return this.testConnection();
  }

  public sendBlenderCommand(
    type: string,
    params: Record<string, unknown> = {},
    timeoutMs = 8000
  ): Promise<{ status: 'success' | 'error'; result?: unknown; message?: string }> {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({
        host: this.config.host,
        port: this.config.port,
      });

      let rawBuffer = '';
      let settled = false;

      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          socket.destroy();
        } catch {
          // ignore
        }
        fn();
      };

      const timer = setTimeout(() => {
        finish(() =>
          reject(
            new Error(
              `Tiempo de espera agotado conectando a Blender en ${this.config.host}:${this.config.port}.`
            )
          )
        );
      }, timeoutMs);

      socket.on('connect', () => {
        const message = JSON.stringify({ type, params });
        socket.write(message, 'utf-8');
      });

      socket.on('data', (chunk: Buffer) => {
        rawBuffer += chunk.toString('utf-8');
        try {
          const parsed = JSON.parse(rawBuffer) as {
            status?: string;
            result?: unknown;
            message?: string;
            error?: string;
          };
          finish(() => {
            if (parsed.status === 'error' || parsed.error) {
              resolve({
                status: 'error',
                message: parsed.message || parsed.error || 'Error ejecutando comando en Blender.',
              });
            } else {
              resolve({
                status: 'success',
                result: parsed.result ?? parsed,
              });
            }
          });
        } catch {
          // Incomplete JSON chunk, keep reading
        }
      });

      socket.on('end', () => {
        if (settled) return;
        if (rawBuffer.trim()) {
          try {
            const parsed = JSON.parse(rawBuffer) as {
              status?: string;
              result?: unknown;
              message?: string;
            };
            finish(() =>
              resolve({
                status: parsed.status === 'error' ? 'error' : 'success',
                result: parsed.result ?? parsed,
                message: parsed.message,
              })
            );
            return;
          } catch {
            // fall through
          }
        }
        finish(() =>
          reject(new Error('Blender cerró la conexión sin devolver respuesta JSON válida.'))
        );
      });

      socket.on('error', (err) => {
        finish(() => reject(err));
      });
    });
  }

  public async testConnection(): Promise<BlenderMcpStatus> {
    const uvxBin = await findBinary(this.config.mcpCommand);
    const uvxInstalled = Boolean(uvxBin);
    let connected = false;
    let scene: BlenderSceneSummary | undefined;
    let error: string | undefined;

    try {
      const res = await this.sendBlenderCommand('get_scene_info', {}, 4500);
      if (res.status === 'success') {
        connected = true;
        scene = parseSceneSummary(res.result);
      } else {
        error = res.message || 'Blender rechazó get_scene_info.';
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      error = /ECONNREFUSED/i.test(msg)
        ? `No se detecta Blender escuchando en ${this.config.host}:${this.config.port}. Abre Blender y activa el addon Blender MCP (botón "Connect / Iniciar Túnel MCP").`
        : msg;
    }

    this.lastStatus = {
      ...this.config,
      connected,
      uvxInstalled,
      mcpConfigPath: this.mcpConfigPath,
      claudeSynced: this.lastStatus.claudeSynced,
      codexSynced: this.lastStatus.codexSynced,
      scene,
      error,
      checkedAt: nowIso(),
    };
    return this.getCachedStatus();
  }

  public async executePython(code: string): Promise<BlenderExecResult> {
    const trimmed = code.trim();
    if (!trimmed) {
      return { ok: false, output: '', error: 'Código Python vacío.' };
    }
    try {
      let res = await this.sendBlenderCommand('execute_code', { code: trimmed }, 25000);
      if (res.status === 'error' && /unknown command/i.test(res.message || '')) {
        res = await this.sendBlenderCommand('execute_blender_code', { code: trimmed }, 25000);
      }
      if (res.status === 'error') {
        return {
          ok: false,
          output: '',
          error: res.message || 'Error ejecutando código Python en Blender.',
        };
      }

      const rawOut =
        typeof res.result === 'string'
          ? res.result
          : res.result && typeof res.result === 'object' && 'result' in res.result
            ? String((res.result as { result?: unknown }).result ?? '')
            : JSON.stringify(res.result, null, 2);

      // Refresh scene summary after edit
      let scene: BlenderSceneSummary | undefined;
      try {
        const sceneRes = await this.sendBlenderCommand('get_scene_info', {}, 4000);
        if (sceneRes.status === 'success') {
          scene = parseSceneSummary(sceneRes.result);
          this.lastStatus.connected = true;
          this.lastStatus.scene = scene;
          this.lastStatus.error = undefined;
          this.lastStatus.checkedAt = nowIso();
        }
      } catch {
        // ignore scene refresh failure
      }

      return {
        ok: true,
        output: rawOut || 'Script ejecutado correctamente en Blender.',
        scene,
      };
    } catch (err) {
      return {
        ok: false,
        output: '',
        error: err instanceof Error ? err.message : 'No se pudo conectar al túnel de Blender.',
      };
    }
  }

  public async syncToClis(): Promise<{
    ok: boolean;
    message: string;
    details: string[];
    status: BlenderMcpStatus;
  }> {
    this.writeMcpConfigFile();
    const details: string[] = [];
    let claudeSynced = false;
    let codexSynced = false;

    const claudeBin = await findBinary('claude');
    if (claudeBin) {
      // Remove previous entry silently if present so update succeeds cleanly
      await runCommandCapture(claudeBin, ['mcp', 'remove', 'blender', '-s', 'user'], {
        timeoutMs: 8000,
      });
      const addRes = await runCommandCapture(
        claudeBin,
        [
          'mcp',
          'add',
          '-s',
          'user',
          'blender',
          '-e',
          `BLENDER_HOST=${this.config.host}`,
          '-e',
          `BLENDER_PORT=${this.config.port}`,
          '--',
          this.config.mcpCommand,
          ...this.config.mcpArgs,
        ],
        { timeoutMs: 12000 }
      );
      if (addRes.code === 0) {
        claudeSynced = true;
        details.push('Claude Code CLI: servidor MCP "blender" registrado en scope user.');
      } else {
        details.push(
          `Claude Code CLI: ${(addRes.stderr || addRes.stdout || 'no se pudo registrar').trim().slice(0, 140)}`
        );
      }
    } else {
      details.push('Claude Code CLI: no instalado (se usará --mcp-config si lo instalas).');
    }

    const codexBin = await findBinary('codex');
    if (codexBin) {
      await runCommandCapture(codexBin, ['mcp', 'remove', 'blender'], { timeoutMs: 8000 });
      const addRes = await runCommandCapture(
        codexBin,
        [
          'mcp',
          'add',
          'blender',
          '--env',
          `BLENDER_HOST=${this.config.host}`,
          '--env',
          `BLENDER_PORT=${this.config.port}`,
          '--',
          this.config.mcpCommand,
          ...this.config.mcpArgs,
        ],
        { timeoutMs: 12000 }
      );
      if (addRes.code === 0) {
        codexSynced = true;
        details.push('Codex CLI: servidor MCP "blender" registrado en ~/.codex/config.toml.');
      } else {
        details.push(
          `Codex CLI: ${(addRes.stderr || addRes.stdout || 'no se pudo registrar').trim().slice(0, 140)}`
        );
      }
    } else {
      details.push('Codex CLI: no instalado.');
    }

    this.lastStatus.claudeSynced = claudeSynced;
    this.lastStatus.codexSynced = codexSynced;
    const status = await this.testConnection();
    const ok = claudeSynced || codexSynced;
    return {
      ok,
      message: ok
        ? 'Túnel Blender MCP sincronizado en los CLIs de agentes.'
        : 'Se guardó la configuración local de Blender MCP (revisa los detalles de CLI).',
      details,
      status,
    };
  }

  public exportAddonFile(): { ok: boolean; filePath: string; message: string } {
    fs.mkdirSync(this.addonDir, { recursive: true });
    const filePath = path.join(this.addonDir, 'dopeyes_blender_bridge.py');
    fs.writeFileSync(filePath, DOP_BLENDER_ADDON_PY, 'utf-8');
    return {
      ok: true,
      filePath,
      message:
        'Addon `dopeyes_blender_bridge.py` generado. En Blender: Edit → Preferences → Add-ons → Install from Disk, actívalo y pulsa "Iniciar Túnel MCP" en la barra lateral (tecla N → DopEyes MCP).',
    };
  }

  public buildAgentPromptContext(): string | null {
    if (!this.config.enabled) return null;
    const st = this.lastStatus;
    const objSummary =
      st.scene && st.scene.objects.length > 0
        ? `Escena actual ("${st.scene.name || 'Scene'}", ${st.scene.objectCount} objetos): ${st.scene.objects
            .slice(0, 15)
            .map((o) => `${o.name}${o.type ? ` [${o.type}]` : ''}`)
            .join(', ')}`
        : st.connected
          ? 'Conectado a Blender (escena lista).'
          : `Túnel configurado en ${this.config.host}:${this.config.port}.`;

    const autoExecHint = this.config.autoExecuteBlocks
      ? `Si no dispones de herramientas MCP nativas en esta sesión (por ejemplo modo API), devuelve un bloque \`\`\`blender-python\\nimport bpy\\n...\\n\`\`\` y DopEyes lo ejecutará automáticamente en vivo dentro de Blender a través del túnel TCP.`
      : '';

    return [
      `[TÚNEL BLENDER MCP ACTIVO (${this.config.host}:${this.config.port})]`,
      `Tienes acceso directo a Blender mediante el servidor MCP "blender" (${this.config.mcpCommand} ${this.config.mcpArgs.join(' ')}).`,
      objSummary,
      `Cuando el usuario pida crear, modelar, texturizar, iluminar, animar o inspeccionar elementos en Blender, usa las herramientas MCP de Blender (como get_scene_info y execute_blender_code / execute_code) para editar directamente la escena abierta.`,
      autoExecHint,
    ]
      .filter(Boolean)
      .join('\n');
  }
}
