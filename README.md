# DopEyes — Centro de Mando Local y Modular para Orquestación Multi-IA

> **Unifica tus suscripciones de IA (Claude, Antigravity, Codex, Tripo3D y ElevenLabs), todos tus assets (código, modelos 3D `.glb`, audio `.mp3`, UI generativa) y el Cerebro Neural de tu proyecto en una sola app de escritorio 100% local, cifrada y diseñada para crear más rápido consumiendo menos tokens.**

---

## ¿Qué problema resuelve DopEyes?

Cuando trabajas con varias suscripciones de IA al mismo tiempo, tu flujo suele fragmentarse en 6 pestañas distintas: copiar contexto de un lado a otro, re-explicar la arquitectura de tu repo una y otra vez (quemando miles de tokens innecesarios), descargar modelos 3D en un sitio, generar voces en otro, revisar diffs en la terminal y perder el rastro de cuánto te queda en tu cuota de 5 horas o semanal.

**DopEyes** reúne todo en un solo entorno local modular:

```mermaid
flowchart LR
    subgraph BEFORE["Flujo Tradicional Fragmentado"]
        direction TB
        B1["Pestaña Claude\n(copiar archivos completos)"]
        B2["Pestaña Codex / ChatGPT\n(re-explicar el proyecto)"]
        B3["Pestaña Tripo3D\n(descargar .glb manual)"]
        B4["Pestaña ElevenLabs\n(descargar .mp3 manual)"]
        B5["Terminal + Navegador\n(sin contexto compartido)"]
        B1 --- B2 --- B3 --- B4 --- B5
    end

    subgraph AFTER["Flujo Unificado con DopEyes"]
        direction TB
        U["Tu Objetivo en 1 Prompt\n(+ Skills + Effort)"]
        BR["Cerebro del Proyecto\n(Solo funciones e hilos relevantes)"]
        OR["Orquestador DAG\n(Delegación paralela + contexto)"]
        AI["Claude · Antigravity · Codex\nTripo3D · ElevenLabs"]
        VA["Bóveda Local Unificada\n(Diffs + Visor 3D + Audio + UI Gen)"]
        U --> BR --> OR --> AI --> VA
    end

    BEFORE -. "Reemplazado por" .-> AFTER
```

---

## Cómo DopEyes ahorra tokens y acelera tu creación

| Estrategia en DopEyes | Qué hace | Impacto en tokens y tiempo |
| :--- | :--- | :--- |
| **Cerebro del Proyecto (Hilos de Funciones)** | Indexa tu repo en `.dopeyes/brain.json`, mapea firmas e hilos `caller → callee` y envía solo los símbolos y extractos exactos que necesita la tarea. | Evita que el agente lea decenas de archivos irrelevantes en cada prompt (**reducción drástica de tokens de entrada**). |
| **Delegación por Especialista (DAG)** | Un coordinador divide la meta y asigna cada subtarea al modelo ideal (ej. modelo ligero para routing, flagship para arquitectura, Tripo para 3D, ElevenLabs para voz). | Dejas de gastar cuota cara de un modelo frontier en tareas que otro especialista o modelo rápido hace mejor. |
| **Control de `Effort` por tarea** | Selecciona `Low · Med · High · XHigh · Max` por proveedor, misión o paso individual (conectado a `--effort` de Claude, `reasoning_effort` de Codex y `thinkingBudget` de Gemini). | Usa `Low/Med` para tareas rutinarias y reserva `High/XHigh/Max` solo para arquitectura y bugs complejos. |
| **Paso automático de contexto (`{{step-1}}`)** | La salida de un paso alimenta automáticamente al siguiente (ej. diálogo de Claude → locución directa en ElevenLabs; descripción visual → modelo `.glb` en Tripo). | Cero copy-paste manual y prompts más limpios sin ruido. |
| **Monitor `Usage Left` (5h + Semanal 7d)** | Mide consumo en ventana móvil de 5 horas y 7 días por proveedor y por modelo, con cuenta regresiva de reinicio y calibración manual. | Te permite balancear trabajo entre Claude, Antigravity y Codex antes de chocar con un límite. |

---

## Arquitectura General del Sistema

```mermaid
flowchart TD
    subgraph UI["Interfaz Modular React + TypeScript + Framer Motion"]
        DOCK["Top Modular Dock\n(Selector de Proyecto · Presets Split-Screen · Botón Cerebro)"]
        MC["Centro de Mando\n(Orquestador DAG · Skills · Sub-Agentes)"]
        ST["Estudio Directo\n(5 IAs · Visor 3D Three.js · Reproductor Audio)"]
        CS["CodeSampler\n(Diffs Git / Snapshots Baseline)"]
        GU["UI Generativa\n(Sandbox HTML/Tailwind/SVG en vivo)"]
        BG["Cerebro Matrix\n(Grafo Neuronal 2 Hemisferios · Lista · Hilos)"]
        TR["Tracking de Agentes\n(Telemetría en vivo · Fases · Cancelar)"]
        WV["WebView Multi-Pestaña\n(Hibernación RAM ON)"]
        WB["Workbench Estilo VS Code\n(Terminal · Problems · Output · Debug · Ports)"]
    end

    subgraph CORE["Proceso Principal Local (Electron · Zero Cloud)"]
        IPC["Preload Bridge (contextIsolation: true)"]
        ENG["Orchestrator Engine (DAG + Sub-Agentes)"]
        BRS["Project Brain Service\n(Parser de símbolos + Hilos de funciones)"]
        EXT["Extensions Service\n(Skills · Plugins · Restricciones)"]
        RED["Escudo Anti-Secretos\n(Redacción en tiempo real)"]
        USG["Usage Ledger\n(Ventanas 5h + 7d por modelo)"]
        VLT["Bóveda Windows DPAPI\n(vault.enc · store.enc · usage.enc · extensions.enc)"]
        WBS["Workbench Service\n(PowerShell/CMD · tsc · Ports · RAM Monitor)"]
    end

    subgraph PROVIDERS["Conexiones Directas Oficiales (HTTPS / CLI Local)"]
        CL["Claude\n(Claude Code CLI OAuth / Anthropic API)"]
        AG["Antigravity\n(agy CLI / Google Gemini API)"]
        CX["Codex\n(Codex CLI OAuth / OpenAI API)"]
        TP["Tripo3D\n(OpenAPI Text/Image-to-3D .glb)"]
        EL["ElevenLabs\n(TTS + SFX + Voces de cuenta)"]
    end

    UI <--> IPC
    IPC <--> ENG
    IPC <--> BRS
    IPC <--> EXT
    IPC <--> WBS
    ENG --> BRS
    ENG --> EXT
    ENG --> RED
    ENG --> USG
    ENG --> VLT
    RED --> PROVIDERS
```

---

## Flujo de una Misión Multi-IA (Ejemplo Real)

Imagina que pides: *"Diseña un NPC robótico para mi juego: escribe su diálogo y componente TypeScript, genera su modelo 3D en Tripo y su voz de presentación en ElevenLabs."*

```mermaid
sequenceDiagram
    actor User as Tú
    participant Brain as Cerebro del Proyecto
    participant Shield as Escudo Anti-Secretos
    participant Orch as Orquestador DAG
    participant Claude as Claude / Codex
    participant Tripo as Tripo3D
    participant Eleven as ElevenLabs
    participant Vault as Bóveda + CodeSampler

    User->>Orch: Objetivo + Skills + Effort
    Orch->>Brain: Consulta símbolos e hilos relevantes
    Brain-->>Orch: Solo funciones y extractos exactos
    Orch->>Shield: Escanea y redacta secretos/tokens
    Shield-->>Orch: Contexto sanitizado
    Orch->>Claude: Genera plan JSON editable
    User->>Orch: Aprueba o edita pasos -> Ejecutar Plan
    par Ejecución en paralelo de ramas independientes
        Orch->>Claude: Paso 1 - Guion y componente TypeScript
        Orch->>Tripo: Paso 2 - Modelo 3D (.glb) desde prompt visual
    end
    Claude-->>Orch: Texto exacto del diálogo + código
    Orch->>Eleven: Paso 3 - Locución TTS usando {{step-1}}
    Tripo-->>Vault: Descarga .glb -> Visor 3D Three.js
    Eleven-->>Vault: Descarga .mp3 -> Reproductor Audio
    Claude-->>Vault: Diffs detectados en CodeSampler
```

---

## Suscripciones y Modelos Soportados

Todos los proveedores cuentan con selector de modelo directo, opción **+ Modelo custom** y botón **Sync API** para sincronizar en vivo el catálogo más reciente habilitado en tu cuenta:

| Proveedor | Modos de Conexión | Modelos Destacados | Capacidades |
| :--- | :--- | :--- | :--- |
| **Claude** *(Anthropic)* | **Suscripción CLI OAuth** (`claude auth login`) o **API Key** | `claude-fable-5-2`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`, alias `opus`/`sonnet`/`haiku` | Orquestación, arquitectura, código profundo, UI generativa, `--effort` nativo |
| **Antigravity** *(Google)* | **CLI (`agy`)** o **Google/Gemini API Key** | `gemini-4-carbon`, `gemini-4-neon`, `gemini-4-argon`, `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.8-live` | Orquestación, contexto masivo, análisis intensivo, `thinkingBudget` |
| **Codex** *(OpenAI)* | **Suscripción CLI OAuth** (`codex login` ChatGPT Plus/Pro) o **API Key** | `gpt-6.2-astra`, `gpt-6.2-sol`, `gpt-6.1-sol`, `gpt-6.1-terra`, `o3`, `o4-mini` | Ingeniería de software, refactors, tests, `reasoning_effort` |
| **Tripo3D** | **API Key oficial** (balance de créditos en vivo) | `v3.1-20260211`, `v3.0`, `v2.5-20250123` | Text-to-3D, Image-to-3D, descarga `.glb` + **Visor 3D interactivo (Three.js)** |
| **ElevenLabs** | **API Key oficial** (cuota de caracteres en vivo) | `eleven_v4`, `eleven_v3`, `eleven_flash_v2_5`, `eleven_multilingual_v2` | Text-to-Speech (voces de tu cuenta), Sound Effects (SFX) + reproductor `.mp3` |

---

## Módulos Principales

### 1. Cerebro del Proyecto (4 Vistas + Estética Matrix)
- **Cerebro Matrix (Nodos)**: fondo digital Matrix en `<canvas>` (optimizado a ~22 FPS y desactivable) con grafo neuronal en **dos hemisferios** (*Lógica/Backend* y *UI/Cliente*), sinapsis animadas `caller → callee`, zoom/pan, filtros por tipo e **Inspector de Sinapsis** al hacer clic en cualquier neurona.
- **Lista**: tabla completa de archivos, lenguaje, líneas y símbolos definidos.
- **Hilos de Funciones**: cadenas visuales `A → B → C` de ejecución.
- **Simulador de Consulta**: prueba qué contexto exacto se inyecta a un agente para cualquier tarea.

### 2. Centro de Mando, Skills, Plugins, Restricciones y Sub-Agentes
- **Skills (Prompt Boosters)**: chips activables (*Arquitecto Clean Code*, *UI Generativa*, *Refactor Quirúrgico*, *Auditor de Seguridad*, *GameDev 3D+Audio*, *Tests & Docs* + personalizadas).
- **Plugins & Addons**: sistema extensible local con importación de manifiestos `.json`.
- **Restricciones (Guardrails)**: confinamiento al workspace, bloqueo de comandos destructivos, modo solo lectura y límites de pasos.
- **Sub-Agentes**: delega en 1 clic a especialistas preconfigurados con su propio proveedor, modelo, skills y acceso al Cerebro.

### 3. CodeSampler & UI Generativa
- **CodeSampler**: visor de diffs en tiempo real vía Git o snapshots baseline locales, con `+añadidas / -eliminadas`, copiar patch y revertir archivos.
- **UI Generativa**: renderiza interfaces HTML/Tailwind/SVG en un sandbox seguro con vista previa **Desktop / Tablet / Móvil** y modo dividido Vista/Código.

### 4. Workbench Inferior Estilo VS Code (`Ctrl + \``) + Optimización RAM
- **TERMINAL**: sesiones multi-pestaña reales de PowerShell y CMD en tu proyecto.
- **PROBLEMS**: diagnósticos reales (`tsc --noEmit` + validación JSON).
- **OUTPUT**: canales filtrables (`Main`, `Orquestador`, `Cerebro`, `CLIs`, `CodeSampler`, `Terminal`).
- **DEBUG CONSOLE**: consola interactiva (`help`, `status`, `memory`, `brain`, `ports`, `missions`, `gc`).
- **PORTS**: escáner de puertos TCP activos en Windows con botones **Abrir en WebView** y **Stop**.
- **WebView con Hibernación RAM** + **Medidor de RAM en vivo** con botón **Optimizar** en la barra de estado.

---

## Seguridad y Privacidad (100% Local · 3 Capas Activas)

```mermaid
flowchart LR
    L1["Capa 1: Cifrado Windows DPAPI\nvault.enc · store.enc\nusage-ledger.enc · extensions.enc"]
    L2["Capa 2: Protección de Repo\n.dopeyes/ auto-añadido a .gitignore\nExclusión de .env, .pem, .key, secrets"]
    L3["Capa 3: Escudo Anti-Secretos\nRedacción en tiempo real de\nAPI Keys, JWTs, AWS, DB URIs, PEM"]
    L1 --> L2 --> L3
```

- **Zero Cloud**: DopEyes no tiene servidor propio ni telemetría; solo se comunica directamente por HTTPS con los proveedores oficiales que tú autorices.
- **OAuth nativo**: las sesiones OAuth de Claude, Codex y Antigravity las gestionan sus propios CLIs oficiales (DopEyes nunca almacena contraseñas ni tokens OAuth).
- **Cifrado en disco**: todos los archivos de datos en `%APPDATA%\DopEyes\` se cifran con `safeStorage` (Windows DPAPI).
- **Logs efímeros**: la salida de Terminal, Output y Debug Console vive únicamente en memoria RAM y se descarta al cerrar la app.

---

## Estructura del Proyecto

```text
DopEyes/
├── shared/
│   ├── types.ts                 # Contratos TypeScript compartidos (IPC, Misiones, Brain, Usage, Workbench)
│   └── providers-meta.ts        # Catálogo de modelos de punta, presets de Effort y cuotas 5h/7d
├── electron/
│   ├── main.ts                  # Proceso principal, protocolo seguro dopeyes-asset://, IPC y flags RAM
│   ├── preload.ts               # Puente contextBridge tipado y aislado
│   ├── security/
│   │   ├── vault.ts             # Cifrado Windows DPAPI (safeStorage) para claves y almacenes locales
│   │   └── redactor.ts          # Filtro Anti-Secretos en tiempo real
│   ├── storage/
│   │   └── store.ts             # Persistencia cifrada de configuración, misiones, assets y UIs generativas
│   ├── providers/               # Adaptadores oficiales: claude.ts, antigravity.ts, codex.ts, tripo.ts, elevenlabs.ts
│   ├── orchestrator/
│   │   └── engine.ts            # Motor DAG multi-IA, sub-agentes, inyección de Cerebro y telemetría
│   └── services/
│       ├── brain.ts             # Indexador de proyectos, hilos de funciones y consulta contextual
│       ├── codesampler.ts       # Diffs Git + Snapshots baseline locales
│       ├── extensions.ts        # Gestor de Skills, Plugins, Restricciones y Sub-Agentes
│       ├── usage.ts             # Ledger cifrado de Usage Left (ventanas 5h + semanal 7d)
│       └── workbench.ts         # Terminal, Problems (tsc), Output, Debug Console, Ports y RAM
├── src/
│   ├── App.tsx                  # Shell modular con split-screen redimensionable y layouts en 1 clic
│   ├── components/              # Sidebar, TopModularDock, BottomWorkbench, StatusBar, BrainNeuralGraph,
│   │                            # ModelSelector, EffortSelector, UsagePanel, ModelViewer3D, AudioPlayerCard
│   └── views/                   # MissionControl, DirectStudio, ProjectBrain, CodeSampler, GenerativeUi,
│                                # AgentTracker, WebViewModule, Extensions, Vault, Connections
└── scripts/
    └── build-electron.mjs       # Compilador esbuild para main.cjs y preload.cjs
```

---

## Instalación y Uso

### Requisitos
- **Windows 10/11** (recomendado) con **Node.js 20+** y **pnpm**.
- *(Opcional)* CLIs oficiales si quieres conectar suscripciones por OAuth:
  - Claude Code: `npm install -g @anthropic-ai/claude-code` → `claude auth login`
  - OpenAI Codex: `npm install -g @openai/codex` → `codex login`
  - Antigravity CLI: `agy`

### Comandos

```powershell
# 1. Instalar dependencias
pnpm install

# 2. Desarrollo con Hot-Reload (Vite + Electron)
pnpm run dev

# 3. Compilar y ejecutar en producción local
pnpm run start

# 4. Verificar tipos TypeScript (Frontend + Electron)
pnpm run typecheck

# 5. Empaquetar instalador nativo para Windows (.exe)
pnpm run dist:win
```

### Guía rápida de 60 segundos
1. **Conecta tu proyecto**: haz clic en la píldora verde de proyecto arriba a la izquierda → **Conectar otra carpeta de proyecto...**
2. **Genera el Cerebro**: pulsa **Generar Cerebro** en la barra superior y explora tu código en **Cerebro Proyecto** (*Cerebro Matrix* o *Lista*).
3. **Autoriza tus IAs**: ve a **Conexiones & Auth**, inicia sesión por OAuth en tus CLIs o guarda tus API Keys cifradas, y selecciona tu plan (`Pro / Max / Plus`) para monitorear tus ventanas de **5h y 7d**.
4. **Orquesta**: ve al **Centro de Mando**, activa las **Skills** que necesites, ajusta el **Effort**, escribe tu meta y ejecuta tu plan multi-IA mientras ves los agentes en **Tracking**, los cambios en **CodeSampler** y los assets 3D/Audio en la **Bóveda**.

---

## Licencia

Este proyecto está distribuido bajo la licencia **MIT**. Consulta el archivo [LICENSE](./LICENSE) para más detalles.
