import type { Metadata, Viewport } from "next";
import { Montserrat, Open_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { InstallSheet } from "@/components/InstallSheet";
import { SessionProvider } from "@/lib/session";
import { ToastProvider } from "@/lib/toast";
import "@/styles/base.css";
import "@/styles/components.css";
import "@/styles/marketing.css";
import "@/styles/app.css";
import "@/styles/creche.css";
import "@/styles/design.css";
import "@/styles/card-servico.css";
import "@/styles/planta.css";
import "@/styles/celular.css";

// Baixadas no build e servidas pelo próprio site (sem Google Fonts em produção).
// Design A: Montserrat 700 nos títulos e nomes de pets; Open Sans no resto.
const display = Montserrat({ subsets: ["latin"], weight: ["700"], variable: "--font-display", display: "swap" });
const body = Open_Sans({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-body",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://pet-sytem.netlify.app"),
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
    <html lang="pt-BR" className={`${display.variable} ${body.variable}`}>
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
