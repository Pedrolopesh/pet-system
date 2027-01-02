import type { Metadata, Viewport } from "next";
import { Nunito_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { InstallSheet } from "@/components/InstallSheet";
import { SessionProvider } from "@/lib/session";
import { ToastProvider } from "@/lib/toast";
import "@/styles/base.css";
import "@/styles/components.css";
import "@/styles/marketing.css";
import "@/styles/app.css";
import "@/styles/creche.css";
import "@/styles/folha.css";
import "@/styles/design.css";
import "@/styles/card-servico.css";
import "@/styles/planta.css";
import "@/styles/hoje-156.css";
import "@/styles/faixa-dia.css";
import "@/styles/planta-157.css";
import "@/styles/gestao.css";
import "@/styles/motorista.css";
import "@/styles/pet-243.css";
import "@/styles/divida-164.css";
import "@/styles/celular.css";

// Baixadas no build e servidas pelo próprio site (sem Google Fonts em produção).
// PET-145: uma família só, Nunito Sans, em todo o site (títulos em 800, texto em 400 ou 700).
const nunito = Nunito_Sans({
  subsets: ["latin"],
  weight: ["400", "600", "700", "800"],
  variable: "--font-nunito",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:8082"),
  title: { default: "Pet System · Gestão para pet shops, creches e clínicas", template: "%s · Pet System" },
  description:
    "Agenda, caixa, estoque, clientes e pets num lugar só. Feito para pet shops, creches e clínicas veterinárias. Teste grátis por 14 dias.",
  icons: { icon: "/favicon.svg", apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }] },
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Pet System", statusBarStyle: "default" },
  openGraph: { images: ["/img/hero-poster.webp"], locale: "pt_BR", siteName: "Pet System" },
};

export const viewport: Viewport = { themeColor: "#17313b", viewportFit: "cover" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className={`${nunito.variable}`}>
      <body>
        <SessionProvider>
          <ToastProvider>{children}</ToastProvider>
          <InstallSheet />
        </SessionProvider>
        {/* Service worker do PWA (PET-9): shell mínimo, só tela de sem conexão. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));",
          }}
        />
      </body>
    </html>
  );
}
