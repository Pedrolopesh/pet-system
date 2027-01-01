"use client";

import { ERROR_CODES, type CloseDayResult } from "@petsystem/contracts";
import { useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { crecheApi } from "@/lib/api";
import { ApiError } from "@/lib/http";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";
import { ActionButton, Drawer } from "./Drawer";

const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

type Passo = "dia" | "escolher" | "confirmar" | "feito";

/**
 * Fechar um dia (PET-245). Sem reservas, fecha direto. Com reservas, mostra quantas são e oferece
 * Avisar tutores (mantém as reservas) ou Liberar vagas (cancela, com confirmação antes).
 * `day` fixo vem da tela do dia; sem ele, a gaveta pede o dia.
 */
export function FecharDia({
  open,
  day: fixo,
  today,
  onClose,
  onDone,
}: {
  open: boolean;
  day?: string;
  today: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const [escolhido, setDay] = useState("");
  const day = fixo ?? escolhido;
  const [passo, setPasso] = useState<Passo>("dia");
  const [reservas, setReservas] = useState(0);
  const [busy, setBusy] = useState(false);
  const [tentou, setTentou] = useState(false);
  const [resultado, setResultado] = useState<CloseDayResult | null>(null);
  const diaRef = useRef<HTMLInputElement>(null);

  // O estado volta ao começo ao fechar a gaveta, para a próxima abertura.
  const fechaTudo = () => {
    setDay("");
    setPasso("dia");
    setReservas(0);
    setTentou(false);
    setResultado(null);
    onClose();
  };

  async function fechar(action?: "avisar" | "liberar", confirm = false) {
    if (!day) {
      setTentou(true);
      diaRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const r = await crecheApi.closeDay({ day, action, confirm });
      setResultado(r);
      if (r.reservations === 0) {
        toast("Dia fechado.", "ok");
        onDone();
        fechaTudo();
      } else {
        setPasso("feito");
        onDone();
      }
    } catch (e) {
      if (e instanceof ApiError && e.code === ERROR_CODES.CONFIRM_REQUIRED) {
        setReservas(Number(e.details?.reservations ?? 0));
        setPasso(action === "liberar" ? "confirmar" : "escolher");
      } else toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  const n = reservas;
  const rotulo = `${n} ${n === 1 ? "reserva" : "reservas"}`;
  const semDia = tentou && !day;

  return (
    <Drawer
      open={open}
      title={`Fechar ${fixo ? `o dia ${dm(fixo)}` : "um dia"}`}
      onClose={fechaTudo}
      footer={
        passo === "feito" ? (
          <button type="button" className="btn" onClick={fechaTudo}>
            Pronto
          </button>
        ) : passo === "escolher" ? (
          <button type="button" className="btn ghost" onClick={fechaTudo}>
            Cancelar
          </button>
        ) : passo === "confirmar" ? (
          <>
            <button type="button" className="btn ghost" onClick={() => setPasso("escolher")}>
              Voltar
            </button>
            <ActionButton busy={busy} onClick={() => void fechar("liberar", true)}>
              {`Cancelar ${rotulo} e fechar`}
            </ActionButton>
          </>
        ) : (
          <>
            <button type="button" className="btn ghost" onClick={fechaTudo}>
              Cancelar
            </button>
            <ActionButton busy={busy} onClick={() => void fechar()}>
              Fechar o dia
            </ActionButton>
          </>
        )
      }
    >
      {passo === "dia" && (
        <div className="tq-stack">
          {!fixo && (
            <label className="field">
              <span>Dia</span>
              <input
                ref={diaRef}
                className="input"
                type="date"
                min={today}
                value={day}
                aria-invalid={semDia ? true : undefined}
                aria-describedby={semDia ? "fd-dia-msg" : undefined}
                onChange={(e) => setDay(e.target.value)}
              />
              {semDia && (
                <small id="fd-dia-msg" className="error com-icone" role="alert">
                  <Icon name="alert" size={16} />
                  Escolha o dia
                </small>
              )}
            </label>
          )}
          <p className="cr-sub">A creche não recebe reservas nesse dia e o tutor vê o aviso no calendário.</p>
        </div>
      )}
      {passo === "escolher" && (
        <div className="tq-stack fd-escolha">
          <div className="cr-alert warn" role="status">
            <div>
              <strong>{`Esse dia tem ${rotulo}`}</strong>
              <p>{`Escolha o que fazer com ${n === 1 ? "ela" : "elas"} antes de fechar ${dm(day)}.`}</p>
            </div>
          </div>
          <button type="button" className="fd-opcao" disabled={busy} onClick={() => void fechar("avisar")}>
            <strong>Avisar tutores</strong>
            <span>As reservas ficam. O dia fecha só para novas reservas e os tutores recebem um e-mail.</span>
          </button>
          <button type="button" className="fd-opcao" disabled={busy} onClick={() => setPasso("confirmar")}>
            <strong>Liberar vagas</strong>
            <span>Cancela as reservas do dia. Pede a sua confirmação antes.</span>
          </button>
        </div>
      )}
      {passo === "confirmar" && (
        <div className="cr-alert warn" role="alert">
          <div>
            <strong>{`Cancelar ${rotulo} de ${dm(day)}?`}</strong>
            <p>Reabrir o dia depois não traz as reservas de volta.</p>
          </div>
        </div>
      )}
      {passo === "feito" && resultado && (
        <div className="tq-stack" role="status">
          <p>
            <strong>{`Dia ${dm(resultado.day)} fechado.`}</strong>
          </p>
          {resultado.action === "liberar" && (
            <p className="cr-sub">{`${resultado.released} ${resultado.released === 1 ? "reserva cancelada" : "reservas canceladas"}.`}</p>
          )}
          {resultado.action === "avisar" && (
            <>
              <p className="cr-sub">
                {`${resultado.emailed.length} ${resultado.emailed.length === 1 ? "tutor recebeu" : "tutores receberam"} o e-mail. As ${resultado.reservations} reservas continuam.`}
              </p>
              {resultado.whatsapp.length > 0 && (
                <>
                  <strong>Sem e-mail cadastrado</strong>
                  <ul className="fd-sem-email">
                    {resultado.whatsapp.map((w, i) => (
                      <li key={`${w.petName}-${i}`}>
                        <span>{`${w.petName} · ${w.tutorName}`}</span>
                        {w.link ? (
                          <a className="btn ghost sm" href={w.link} target="_blank" rel="noopener noreferrer">
                            Avisar no WhatsApp
                          </a>
                        ) : (
                          <small>Sem telefone cadastrado</small>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
      )}
    </Drawer>
  );
}

/** Reabre o dia; só tira o fechamento. Devolve se deu certo. */
export async function reabrirDia(day: string, toast: ReturnType<typeof useToast>): Promise<boolean> {
  try {
    await crecheApi.reopenDay(day);
    toast(`Dia ${dm(day)} reaberto. Reservas canceladas não voltam.`, "ok");
    return true;
  } catch (e) {
    toast(friendly(e), "error");
    return false;
  }
}
