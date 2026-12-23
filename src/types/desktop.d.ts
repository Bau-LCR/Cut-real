export {}

declare global {
  interface Window {
    cutRealDesktop?: {
      isDesktop: true
      open(url: string, bounds: { x: number; y: number; width: number; height: number }): Promise<{ ok: boolean }>
      navigate(url: string): Promise<{ ok: boolean }>
      setBounds(bounds: { x: number; y: number; width: number; height: number }): void
      close(): Promise<{ ok: boolean }>
      back(): Promise<{ ok: boolean }>
      forward(): Promise<{ ok: boolean }>
      reload(): Promise<{ ok: boolean }>
      getPageContent(): Promise<{ url: string; title: string; text: string }>
      setBlocking(enabled: boolean): Promise<{ enabled: boolean }>
      setSecurityMode(enabled: boolean): Promise<{ enabled: boolean; blockingEnabled: boolean; privateMode: boolean; vpn: string }>
      setPrivateMode(enabled: boolean): Promise<{ enabled: boolean }>
      clearData(): Promise<{ ok: boolean }>
      onNavigation(callback: (data: { url: string; title: string; canGoBack: boolean; canGoForward: boolean }) => void): () => void
      onLoadError(callback: (data: { code?: number; description?: string; url?: string }) => void): () => void
      onDownload(callback: (data: { state: string; filename: string; path?: string }) => void): () => void
    }
  }
}
