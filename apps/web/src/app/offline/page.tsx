import type { Metadata } from "next";

// Tela de "sem conexão" do app instalado (PET-9): o service worker pré-cacheia esta página e
// responde com ela quando a navegação falha. Marca e cor do Pet System, sem conteúdo em cache.
export const metadata: Metadata = { title: "Sem conexão" };

export default function Page() {
  return (
    <div className="offline-shell">
      <span className="offline-mark" aria-hidden="true">🐾</span>
      <h1>Sem conexão</h1>
      <p className="muted">O Pet System precisa de internet para mostrar seus agendamentos. Confira a conexão e tente de novo.</p>
    </div>
  );
}
