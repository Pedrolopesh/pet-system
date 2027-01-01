"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Icon } from "@/components/Icon";
import { authApi } from "@/lib/api";
import { ApiError } from "@/lib/http";
import { lojaLink, useLoja } from "@/lib/loja";
import { friendly } from "@/lib/messages";
import { useSession } from "@/lib/session";
import { useEntrada } from "./AuthShell";

export function LoginForm() {
  const params = useSearchParams();
  const router = useRouter();
  const { me, start, restore, logout } = useSession();
  const entrada = useEntrada();
  const loja = useLoja();
  // O endereço /<loja>/entrar/ só escolhe a marca: conta de outra loja não entra por ele.
  const lojaPedida = entrada.estado === "loja" ? entrada.slug : "";
  const deOutraLoja = (slug: string | null | undefined) => lojaPedida !== "" && slug !== lojaPedida;
  const [modeState, setMode] = useState<"login" | "signup" | "code">(params.get("criar") ? "signup" : "login");
  // Conta nova cria uma loja nova: no endereço de uma creche só existe entrar (e ?criar é ignorado).
  const mode = lojaPedida && modeState === "signup" ? "login" : modeState;
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"form" | "demo" | null>(null);
  const [error, setError] = useState("");
  const [faltas, setFaltas] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    shopName: "",
    name: "",
    email: "",
    password: "",
  });
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    // Digitar no campo limpa o aviso dele (e o do topo, se era o último).
    const chave = k === "password" ? "senha" : k;
    setFaltas((atual) => {
      if (!atual[chave]) return atual;
      const resto = { ...atual };
      delete resto[chave];
      if (Object.keys(resto).length === 0) setError("");
      return resto;
    });
  };

  const next = () => {
    const target = params.get("next");
    router.replace(target?.startsWith("/app") ? target : "/app/");
  };

  // Já logado: vai direto para o sistema.
  // Em /<loja>/entrar/, quem já está logado numa loja diferente fica aqui e vê o aviso.
  useEffect(() => {
    if (entrada.estado === "carregando") return;
    void restore().then((ok) => ok && !lojaPedida && router.replace("/app/"));
  }, [restore, router, entrada.estado, lojaPedida]);
  useEffect(() => {
    const livre = lojaPedida === "" || me?.shop.slug === lojaPedida;
    if (me && livre && entrada.estado !== "carregando") router.replace("/app/");
  }, [me, router, entrada.estado, lojaPedida]);

  const faltaEmail = (v: string) => (v.trim() ? "" : "Informe seu e-mail");
  // O foco vai para o primeiro campo com aviso só ao enviar: enquanto a pessoa digita, ele não sai do lugar.
  const [pedidoDeFoco, setPedidoDeFoco] = useState(0);
  useEffect(() => {
    if (pedidoDeFoco) document.querySelector<HTMLElement>('form [aria-invalid="true"]')?.focus();
  }, [pedidoDeFoco]);
  const faltaSenha = (v: string, nova: boolean) =>
    !v ? "Informe sua senha" : nova && v.length < 8 ? "A senha precisa ter pelo menos 8 caracteres" : "";
  function conferir(campos: Record<string, string>) {
    const f = Object.fromEntries(Object.entries(campos).filter(([, m]) => m));
    setFaltas(f);
    if (Object.keys(f).length) setPedidoDeFoco((n) => n + 1);
    // O mesmo texto aparece no topo e junto ao campo vazio.
    setError(Object.values(f)[0] ?? "");
    return Object.keys(f).length === 0;
  }
  /** Erros da API que caem num campo: senha errada só sob a senha; os demais só no topo. */
  function errosPorCampo(err: unknown): Record<string, string> {
    if (!(err instanceof ApiError)) return {};
    if (err.code === "INVALID_CREDENTIALS") return { senha: "E-mail ou senha incorretos." };
    if (err.code !== "VALIDATION_ERROR") return {};
    const issues = (err.details?.issues ?? []) as { path: string; message: string }[];
    const campos: Record<string, string> = {};
    for (const issue of issues) {
      const campo = issue.path.split(".").pop()?.replace(/\[\d+\]/g, "") ?? "";
      if (campo === "password") campos.senha = "A senha precisa ter pelo menos 8 caracteres";
      else if (campo === "email") campos.email = "Informe um e-mail válido.";
      else if (campo === "shopName") campos.shopName = "Informe o nome da creche";
      else if (campo === "name") campos.name = "Informe seu nome";
      else if (campo) campos[campo] = issue.message.endsWith(".") ? issue.message : `${issue.message}.`;
    }
    return campos;
  }
  const aviso = (campo: string) =>
    faltas[campo] ? (
      <small id={`login-${campo}-msg`} className="error com-icone" role="alert">
        <Icon name="alert" size={16} />
        {faltas[campo]}
      </small>
    ) : null;
  const ligacao = (campo: string) => ({
    "aria-invalid": faltas[campo] ? true : undefined,
    "aria-describedby": faltas[campo] ? `login-${campo}-msg` : undefined,
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (
      !conferir({
        ...(mode === "signup"
          ? { shopName: form.shopName.trim() ? "" : "Informe o nome da creche", name: form.name.trim() ? "" : "Informe seu nome" }
          : {}),
        email: faltaEmail(form.email),
        senha: faltaSenha(form.password, mode === "signup"),
      })
    )
      return;
    setBusy("form");
    try {
      const res =
        mode === "login"
          ? await authApi.login({ email: form.email, password: form.password })
          : await authApi.signup({
              shopName: form.shopName,
              name: form.name,
              email: form.email,
              password: form.password,
              businessTypes: ["creche", "hotel"],
              withSampleData: false,
            });
      if (deOutraLoja(res.shop?.slug)) return recusar();
      start(res);
      next();
    } catch (err) {
      setError(friendly(err));
      setFaltas(errosPorCampo(err));
      setBusy(null);
    }
  }

  async function submitCode(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!conferir({ email: faltaEmail(form.email), ...(codeSent ? { code: code.trim().length === 6 ? "" : "Digite os 6 números do código" } : {}) })) return;
    setBusy("form");
    try {
      if (!codeSent) {
        await authApi.requestCode(form.email);
        setCodeSent(true);
        setBusy(null);
        return;
      }
      const res = await authApi.verifyCode(form.email, code.trim());
      if (deOutraLoja(res.shop?.slug)) return recusar();
      start(res);
      next();
    } catch (err) {
      setError(friendly(err));
      setFaltas(errosPorCampo(err));
      setBusy(null);
    }
  }

  /** Conta de outra loja: a sessão não é aberta neste navegador. */
  function recusar() {
    setError("Esta conta não é desta creche. Entre pelo endereço da sua própria creche.");
    setBusy(null);
  }

  function backToPassword() {
    setMode("login");
    setCodeSent(false);
    setCode("");
    setError("");
    setFaltas({});
  }

  async function demo() {
    setError("");
    setFaltas({});
    setBusy("demo");
    try {
      start(await authApi.demo());
      next();
    } catch (err) {
      setError(friendly(err));
      setBusy(null);
    }
  }

  if (entrada.estado === "inexistente")
    return (
      <>
        <h1>Endereço não encontrado</h1>
        <p className="muted">Não encontramos uma creche neste endereço. Confira o link com a sua creche ou entre pelo Pet System.</p>
        <a className="btn lg" href="/entrar/">
          Ir para a entrada do Pet System
        </a>
      </>
    );
  if (entrada.estado === "falha")
    return (
      <>
        <h1>Não deu para abrir agora</h1>
        <p className="muted" role="alert">
          Não conseguimos falar com o servidor. Confira a conexão e tente de novo.
        </p>
        <button className="btn lg" onClick={entrada.tentar}>
          Tentar de novo
        </button>
      </>
    );
  if (entrada.estado === "carregando") return <p className="muted" role="status">Abrindo o endereço da creche...</p>;
  if (entrada.estado === "loja" && me && deOutraLoja(me.shop.slug))
    return (
      <>
        <h1>{entrada.shop.name}</h1>
        <p className="muted">Este navegador está com outra conta aberta. Saia dela para entrar nesta creche.</p>
        <button className="btn lg" onClick={() => void logout()}>
          Sair e entrar nesta creche
        </button>
      </>
    );

  return (
    <>
      <h1>{mode === "signup" ? "Criar minha conta" : entrada.estado === "loja" ? `Entrar em ${entrada.shop.name}` : "Entrar"}</h1>
      <p className="muted">
        {mode === "login"
          ? "Use o e-mail e a senha do cadastro."
          : mode === "code"
            ? codeSent
              ? "Enviamos um código de 6 dígitos para o seu e-mail. Digite-o abaixo."
              : "Informe seu e-mail e toque em Enviar código. Você recebe 6 dígitos, sem senha."
            : "14 dias grátis com tudo liberado. Sem cartão."}
      </p>
      {params.get("expirou") && <p className="badge warn">Sua sessão expirou. Entre de novo.</p>}

      {!lojaPedida && (
        <div className="tabs" role="tablist" aria-label="Entrar ou criar conta">
          <button role="tab" aria-selected={mode !== "signup"} onClick={backToPassword}>
            Entrar
          </button>
          <button role="tab" aria-selected={mode === "signup"} onClick={() => (setMode("signup"), setError(""), setFaltas({}))}>
            Criar conta
          </button>
          <span className={`pill ${mode === "signup" ? "signup" : "login"}`} />
        </div>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {mode === "code" ? (
        <form className="form" onSubmit={submitCode} noValidate>
          <label className="field">
            <span>E-mail</span>
            <input
              className="input"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              readOnly={codeSent}
              value={form.email}
              {...ligacao("email")}
              onChange={(e) => set("email", e.target.value)}
            />
            {aviso("email")}
          </label>
          {codeSent && (
            <label className="field">
              <span>Código recebido por e-mail</span>
              <input
                className="input"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                pattern="[0-9]{6}"
                maxLength={6}
                autoFocus
                value={code}
                {...ligacao("code")}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              />
              {aviso("code")}
              <small className="muted">
                Se o e-mail tiver conta, o código chega em instantes e vale 10 minutos. Veja também o spam.
              </small>
            </label>
          )}
          <p className="muted small" data-testid="aviso-tutor">
            É tutor? Este código é só para a equipe.{" "}
            {lojaPedida ? (
              <Link href={lojaLink({ ...loja, slug: lojaPedida }, "portal")}>Entre pelo portal do tutor</Link>
            ) : (
              "Entre pelo portal, com o link que a sua creche enviou."
            )}
          </p>
          <button className="btn lg" disabled={busy !== null}>
            {busy === "form" ? "Aguarde..." : codeSent ? "Entrar com código" : "Enviar código"}
          </button>
          {codeSent && (
            <button
              type="button"
              className="btn ghost"
              disabled={busy !== null}
              onClick={() => (setCodeSent(false), setCode(""), setError(""))}
            >
              Enviar novo código
            </button>
          )}
          <button type="button" className="btn ghost" disabled={busy !== null} onClick={backToPassword}>
            Entrar com senha
          </button>
        </form>
      ) : (
        <form className="form" onSubmit={submit} noValidate>
          {mode === "signup" && (
            <>
              <label className="field">
                <span>Nome da creche</span>
                <input
                  className="input"
                  required
                  maxLength={80}
                  autoComplete="organization"
                  value={form.shopName}
                  {...ligacao("shopName")}
                  onChange={(e) => set("shopName", e.target.value)}
                />
                {aviso("shopName")}
              </label>
              <label className="field">
                <span>Seu nome</span>
                <input
                  className="input"
                  required
                  maxLength={80}
                  autoComplete="name"
                  value={form.name}
                  {...ligacao("name")}
                  onChange={(e) => set("name", e.target.value)}
                />
                {aviso("name")}
              </label>
            </>
          )}
          <label className="field">
            <span>E-mail</span>
            <input
              className="input"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              value={form.email}
              {...ligacao("email")}
              onChange={(e) => set("email", e.target.value)}
            />
            {aviso("email")}
          </label>
          <label className="field">
            <span>Senha</span>
            <input
              className="input"
              type="password"
              required
              minLength={mode === "signup" ? 8 : 1}
              maxLength={128}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              value={form.password}
              {...ligacao("senha")}
              onChange={(e) => set("password", e.target.value)}
            />
            {aviso("senha")}
            {mode === "signup" && <small className="muted">Pelo menos 8 caracteres.</small>}
          </label>
          <button className="btn lg" disabled={busy !== null}>
            {busy === "form" ? "Aguarde..." : mode === "login" ? "Entrar" : "Criar conta e começar"}
          </button>
          {mode === "login" && (
            <button
              type="button"
              className="btn lg ghost"
              disabled={busy !== null}
              onClick={() => (setMode("code"), setError(""))}
            >
              Entrar com código por e-mail
            </button>
          )}
        </form>
      )}

      <div className="divider">
        <span>ou</span>
      </div>
      <p className="muted demo-phrase">Quer ver o sistema com dados de exemplo?</p>
      <button className="btn lg ghost demo" disabled={busy !== null} onClick={demo}>
        {busy === "demo" ? "Abrindo a demonstração..." : "Entrar na creche de demonstração"}
      </button>
    </>
  );
}
