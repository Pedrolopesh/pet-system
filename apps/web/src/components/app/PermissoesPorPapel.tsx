"use client";

import { LABELS, PERMISSIONS, USER_ROLES, can as roleCan, type UserRole } from "@petsystem/contracts";
import Link from "next/link";
import { PageHeader } from "@/components/app/PageHeader";
import { Icon } from "@/components/Icon";
import { useSession } from "@/lib/session";

/** Texto de cada ação em português simples. Só leitura: as regras vêm de PERMISSIONS (contracts). */
export const PERMISSION_TEXTS: Record<keyof typeof PERMISSIONS, { title: string; text: string }> = {
  manageAccount: { title: "Convidar e remover pessoas", text: "Convidar e remover pessoas, trocar o plano e os dados da loja." },
  manageShop: { title: "Gerir a loja", text: "Serviços, preços, pacotes, equipe, financeiro e relatórios." },
  overbook: { title: "Encaixar acima do limite", text: "Passar do limite de vagas ou de transporte, depois do aviso." },
  editBrand: { title: "Trocar a marca", text: "Logo, foto de capa e cores da creche." },
  publishMarketing: { title: "Publicar marketing", text: "Editar, agendar e publicar posts nas redes." },
  connectInstagram: { title: "Conectar o Instagram", text: "Ligar e desligar a conta da creche." },
  manageTranscription: { title: "Ligar a transcrição de áudio", text: "Liberar o envio do áudio a um serviço externo, depois do aviso." },
  manageDiaryConfig: { title: "Configurar momentos e áudio", text: "Ligar e desligar os momentos do dia e o áudio do diário." },
};

const ACTIONS = Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[];

export function PermissoesPorPapel() {
  const { me } = useSession();
  const mine = me?.user.role as UserRole | undefined;
  return (
    <div className="stack-page permissoes">
      <PageHeader
        title="Permissões"
        subtitle="O que cada papel pode fazer no sistema. Só para consulta: para mudar o papel de alguém, use Pessoas com acesso em Configurações."
      >
        <Link className="btn ghost" href="/app/equipe/">
          Ver a equipe
        </Link>
      </PageHeader>
      <div className="perm-grid">
        {USER_ROLES.map((role) => (
          <section key={role} className="card panel perm-card" aria-label={LABELS.userRole[role]}>
            <h3>
              {LABELS.userRole[role]}
              {mine === role && <span className="badge"> Você</span>}
            </h3>
            <ul className="perm-lista">
              {ACTIONS.map((a) => {
                const ok = roleCan(role, a);
                return (
                  <li key={a} className={ok ? "sim" : "nao"}>
                    <span className="perm-marca" aria-hidden="true">
                      <Icon name={ok ? "check" : "close"} size={16} />
                    </span>
                    <span>
                      <strong>{PERMISSION_TEXTS[a].title}</strong>
                      <small>{PERMISSION_TEXTS[a].text}</small>
                    </span>
                    <span className="perm-estado">{ok ? "Pode" : "Não pode"}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <p className="muted small">
        Atendente também registra entradas, saídas e vendas do dia. O dono pode liberar a troca da marca para uma pessoa
        específica, em Configurações.
      </p>
    </div>
  );
}
