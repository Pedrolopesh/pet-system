"use client";

import type { DriverInvite, DriverListItem, Employee } from "@petsystem/contracts";
import { LABELS, ROLES, roleInBusinessTypes } from "@petsystem/contracts";
import Link from "next/link";
import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { ConvidarMotorista } from "@/components/app/ConvidarMotorista";
import { PageHeader } from "@/components/app/PageHeader";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { Avatar, EmptyState, Skeletons } from "@/components/ui";
import { driversApi, employeesApi } from "@/lib/api";
import { brl } from "@/lib/format";
import { friendly } from "@/lib/messages";
import { useSession } from "@/lib/session";
import { soCreche } from "@/lib/theme";
import { useToast } from "@/lib/toast";

export default function TeamPage() {
  const toast = useToast();
  const { me, can } = useSession();
  const manage = can("manageShop");
  const crecheSo = soCreche(me?.shop.businessTypes);
  const [list, setList] = useState<Employee[] | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [form, setForm] = useState({ name: "", role: "atendente" as Employee["role"], active: true });
  const [error, setError] = useState("");

  useEffect(() => {
    employeesApi.list().then(setList, (e) => toast(friendly(e), "error"));
  }, [toast]);

  // PET-195: só o dono convida motorista (manageAccount); os outros papéis nem veem a seção.
  const owner = can("manageAccount");
  const [drivers, setDrivers] = useState<DriverListItem[] | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [newInvite, setNewInvite] = useState<DriverInvite | null>(null);
  const [reissuing, setReissuing] = useState("");
  const [chooseOpen, setChooseOpen] = useState(false);
  const [driversError, setDriversError] = useState(false);
  const loadDrivers = useCallback(() => {
    driversApi.list().then(
      (list) => {
        setDriversError(false);
        setDrivers(list);
      },
      () => setDriversError(true),
    );
  }, []);
  function openDriverInvite() {
    setNewInvite(null);
    setChooseOpen(false);
    setInviteOpen(true);
  }
  useEffect(() => {
    if (owner) loadDrivers();
  }, [owner, loadDrivers]);
  async function newCode(d: DriverListItem) {
    setReissuing(d.id);
    try {
      setNewInvite(await driversApi.reissue(d.id));
      setInviteOpen(true);
      loadDrivers();
    } catch (err) {
      toast(friendly(err), "error");
    } finally {
      setReissuing("");
    }
  }

  // PET-212: função de tipo de negócio desligado fica fora do ranking, numa seção à parte.
  // Inativos também saem do ranking: vão para a seção à parte, com a etiqueta "Inativo".
  const inRanking = (list ?? []).filter((e) => e.active && roleInBusinessTypes(e.role, me?.shop.businessTypes));
  const outside = (list ?? []).filter((e) => !e.active || !roleInBusinessTypes(e.role, me?.shop.businessTypes));
  const ranked = [...inRanking].sort(
    (a, b) => Number(b.active) - Number(a.active) || b.revenueThisMonth - a.revenueThisMonth,
  );
  const top = Math.max(1, ...inRanking.map((e) => e.revenueThisMonth));
  const month = new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(new Date());

  function openForm(e?: Employee) {
    setEditing(e ?? null);
    setForm({ name: e?.name ?? "", role: e?.role ?? "atendente", active: e?.active ?? true });
    setError("");
    setFormOpen(true);
  }
  async function save(ev: FormEvent) {
    ev.preventDefault();
    const name = form.name.trim();
    if (!name) {
      setError("Preencha o nome do profissional.");
      return;
    }
    try {
      if (editing) {
        const updated = await employeesApi.update(editing.id, { ...form, name });
        setList((all) => all?.map((x) => (x.id === updated.id ? updated : x)) ?? null);
      } else {
        const created = await employeesApi.create({ ...form, name });
        setList((all) => [...(all ?? []), created]);
      }
      toast("Equipe atualizada.");
      setFormOpen(false);
    } catch (err) {
      setError(friendly(err));
    }
  }

  return (
    <div className="stack-page equipe">
      <PageHeader
        title="Equipe"
        subtitle={
          crecheSo
            ? `Quem atende, com atendimentos e diárias no ranking de ${month}. Quem está inativo não aparece na agenda.`
            : `Quem atende e vende, com o ranking do mês de ${month}. Quem está inativo não aparece no caixa nem na agenda.`
        }
      >
        {owner && (
          <button className="btn" onClick={() => setChooseOpen(true)}>
            <Icon name="plus" size={18} /> Convidar
          </button>
        )}
        {manage && (
          <button className={owner ? "btn ghost" : "btn"} onClick={() => openForm()}>
            {!owner && <Icon name="plus" size={18} />} Adicionar profissional
          </button>
        )}
      </PageHeader>
      {!list ? (
        <div className="team-grid">
          <Skeletons count={4} height={150} />
        </div>
      ) : list.length ? (
        <div className="team-grid">
          {ranked.map((e, i) => (
            <article
              key={e.id}
              className="member card rise"
              style={{ "--i": i } as CSSProperties}
            >
              <div className="head">
                <span className="member-avatar">
                  <Avatar name={e.name} size={46} />
                </span>
                <div>
                  <strong className="member-nome" title={e.name}>
                    {e.name}
                  </strong>
                  <span className="member-tags">
                    <span className="badge">{LABELS.role[e.role]}</span>
                    {i === 0 && e.revenueThisMonth > 0 && (
                      <span className="crown" title={crecheSo ? "Mais atendimentos no mês" : "Mais vendas no mês"}>
                        🏆 1º
                      </span>
                    )}
                  </span>
                </div>
                {manage && (
                  <button className="icon-btn" aria-label={`Editar ${e.name}`} onClick={() => openForm(e)}>
                    <Icon name="edit" size={18} />
                  </button>
                )}
              </div>
              <div className="nums">
                <div>
                  <small>{crecheSo ? "Atendimentos" : "Vendas"}</small>
                  <strong className="num">{e.salesThisMonth}</strong>
                </div>
                <div>
                  <small>{crecheSo ? "Faturado" : "Receita"}</small>
                  <strong className="num">{brl(e.revenueThisMonth)}</strong>
                </div>
              </div>
              <div className="meter" aria-hidden="true">
                <span style={{ "--w": e.revenueThisMonth / top } as CSSProperties} />
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          icon="badge"
          title="Ninguém na equipe"
          text={
            crecheSo
              ? "Cadastre quem atende para registrar atendimentos e diárias e montar a agenda"
              : "Cadastre quem atende para registrar vendas e montar a agenda."
          }
        >
          {manage && (
            <button className="btn sm" onClick={() => openForm()}>
              Adicionar profissional
            </button>
          )}
        </EmptyState>
      )}
      {outside.length > 0 && (
        <section className="equipe-fora" aria-label="Fora do ranking">
          <h3>Fora do ranking</h3>
          <p className="muted">
            Inativos e funções de tipos de negócio desligados em Configurações. Continuam cadastrados e podem ser editados.
          </p>
          <ul className="equipe-fora-lista">
            {outside.map((e) => (
              <li key={e.id} className="card">
                <Avatar name={e.name} size={36} />
                <div>
                  <strong title={e.name}>{e.name}</strong>
                  <span className="member-tags">
                    <span className="badge gray">{LABELS.role[e.role]}</span>
                    {!e.active && <span className="badge gray">Inativo</span>}
                  </span>
                </div>
                {manage && (
                  <button className="icon-btn" aria-label={`Editar ${e.name}`} onClick={() => openForm(e)}>
                    <Icon name="edit" size={18} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {owner && (
        <section className="equipe-motoristas" aria-label="Motoristas">
          <h3>Motoristas</h3>
          <p className="muted">Entram só com um código pelo WhatsApp e veem apenas a rota do dia.</p>
          {driversError ? (
            <div className="card equipe-motoristas-aviso" role="alert">
              <Icon name="alert" size={20} />
              <div>
                <strong>Não deu para carregar os motoristas</strong>
                <p className="muted">Confira a conexão e tente de novo.</p>
              </div>
              <button className="btn sm" onClick={loadDrivers}>
                Tentar de novo
              </button>
            </div>
          ) : !drivers ? (
            <div className="team-grid">
              <Skeletons count={2} height={150} />
            </div>
          ) : drivers.length === 0 ? (
            <div className="card equipe-motoristas-aviso">
              <Icon name="users" size={20} />
              <div>
                <strong>Nenhum motorista ainda</strong>
                <p className="muted">Convide pelo WhatsApp. Ele entra com um código e vê só a rota do dia.</p>
              </div>
              <button className="btn sm" onClick={openDriverInvite}>
                Convidar motorista
              </button>
            </div>
          ) : (
            <div className="team-grid">
              {drivers.map((d, i) => (
                <article key={d.id} className="member card rise" style={{ "--i": i } as CSSProperties}>
                  <div className="head">
                    <span className="member-avatar">
                      <Avatar name={d.name} size={46} />
                    </span>
                    <div>
                      <strong className="member-nome" title={d.name}>
                        {d.name}
                      </strong>
                      <span className="member-tags">
                        <span className="badge">Motorista</span>
                        <span className={`badge ${d.state === "ativo" ? "" : "gray"}`}>
                          {d.state === "ativo" ? "Ativo" : "Convite enviado"}
                        </span>
                      </span>
                    </div>
                  </div>
                  <p className="muted small">Celular {d.phoneMasked}</p>
                  <button className="btn sm ghost" disabled={reissuing === d.id} onClick={() => void newCode(d)}>
                    Mandar um código novo
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
      <Modal open={chooseOpen} title="Convidar" onClose={() => setChooseOpen(false)}>
        <div className="equipe-escolha">
          <Link className="card equipe-escolha-opcao" href="/app/configuracoes/">
            <strong>Convidar para o sistema</strong>
            <span className="muted">Gerente ou atendente, com e-mail e senha.</span>
          </Link>
          <button type="button" className="card equipe-escolha-opcao" onClick={openDriverInvite}>
            <strong>Motorista</strong>
            <span className="muted">Entra com um código pelo WhatsApp e vê só a rota do dia.</span>
          </button>
        </div>
      </Modal>
      <ConvidarMotorista
        key={newInvite?.code ?? "novo"}
        open={inviteOpen}
        initial={newInvite}
        onClose={() => setInviteOpen(false)}
        onInvited={loadDrivers}
      />
      <Modal
        open={formOpen}
        title={editing ? "Editar profissional" : "Novo profissional"}
        onClose={() => setFormOpen(false)}
        footer={
          <button className="btn" form="emp-form">
            Salvar
          </button>
        }
      >
        {/* noValidate: o aviso do navegador não aparece no iPhone; a mensagem é a nossa, junto do campo. */}
        <form id="emp-form" className="form-grid" onSubmit={save} noValidate>
          <label className="field full">
            <span>Nome</span>
            <input
              className="input"
              required
              maxLength={80}
              aria-invalid={!!error && !form.name.trim()}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            {error && !form.name.trim() && <small className="error" role="alert">{error}</small>}
          </label>
          <label className="field">
            <span>Função</span>
            <select
              className="select"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value as Employee["role"] })}
            >
              {/* Função de serviço desligado não é oferecida; quem já a tem continua vendo a própria. */}
              {ROLES.filter((r) => r === form.role || roleInBusinessTypes(r, me?.shop.businessTypes)).map((r) => (
                <option key={r} value={r}>
                  {LABELS.role[r]}
                </option>
              ))}
            </select>
          </label>
          <label className="check-row field-end">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
            />{" "}
            {crecheSo ? "Ativo (aparece na agenda e nos atendimentos)" : "Ativo (aparece no caixa e na agenda)"}
          </label>
          {error && form.name.trim() && <p className="error full" role="alert">{error}</p>}
        </form>
      </Modal>
    </div>
  );
}
