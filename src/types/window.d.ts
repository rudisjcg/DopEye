import type React from 'react';
import type { DopEyesAPI } from '@shared/types';

declare global {
  interface Window {
    dopeyes: DopEyesAPI;
  }

  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement> & {
          src?: string;
          partition?: string;
          allowpopups?: boolean;
          preload?: string;
          useragent?: string;
        },
        HTMLElement
      >;
    }
  }
}

export interface ElectronWebviewElement extends HTMLElement {
  src: string;
  loadURL: (url: string) => Promise<void>;
  reload: () => void;
  goBack: () => void;
  goForward: () => void;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  getURL: () => string;
  getTitle: () => string;
}

export {};
