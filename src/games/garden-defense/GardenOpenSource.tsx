import './GardenOpenSource.css'

export function GardenOpenSource({ onExit }: { onExit: () => void }) {
  return <main className="garden-open-source">
    <header className="garden-open-source-head">
      <div>
        <span className="garden-open-source-kicker">CUT-REAL ARCADE · PROYECTO DE CÓDIGO ABIERTO</span>
        <h1>Plants vs. Zombies — edición comunitaria</h1>
        <p>Una versión gratuita para navegador, publicada bajo licencia MIT por su autor.</p>
      </div>
      <button onClick={onExit}>← Volver a juegos</button>
    </header>
    <section className="garden-open-source-frame">
      <iframe
        title="Plants vs Zombies — juego comunitario de código abierto"
        src="https://plantsvszombiesjs.github.io/"
        allow="fullscreen; autoplay"
        allowFullScreen
        loading="eager"
      />
    </section>
    <footer className="garden-open-source-credit">
      <span>Proyecto original: Valentyn Kolesnikov · Licencia MIT.</span>
      <a href="https://github.com/plantsvszombiesjs/plantsvszombiesjs.github.io" target="_blank" rel="noreferrer">Código fuente y licencia</a>
      <a href="https://plantsvszombiesjs.github.io/" target="_blank" rel="noreferrer">Abrir el juego en otra pestaña</a>
    </footer>
    <p className="garden-open-source-note">Es una recreación comunitaria no oficial; no está afiliada a PopCap ni a EA.</p>
  </main>
}
