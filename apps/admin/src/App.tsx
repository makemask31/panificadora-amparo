import type { EuAdmin } from "@amparo/shared";
import { useEffect, useState } from "react";
import { ErroApi, api } from "./lib/api";
import { Ajustes } from "./paginas/Ajustes";
import { Cozinha } from "./paginas/Cozinha";
import { Entrega } from "./paginas/Entrega";
import { Mesas } from "./paginas/Mesas";
import { Pedidos } from "./paginas/Pedidos";
import { Produtos } from "./paginas/Produtos";
import { Reels } from "./paginas/Reels";

const PAGINAS = {
  pedidos: { titulo: "Pedidos", Componente: Pedidos, soDono: false },
  cozinha: { titulo: "Cozinha", Componente: Cozinha, soDono: false },
  produtos: { titulo: "Produtos e preços", Componente: Produtos, soDono: true },
  reels: { titulo: "Vídeos", Componente: Reels, soDono: true },
  mesas: { titulo: "Mesas e QR", Componente: Mesas, soDono: true },
  entrega: { titulo: "Entrega", Componente: Entrega, soDono: true },
  ajustes: { titulo: "Ajustes", Componente: Ajustes, soDono: true },
} as const;
type Pagina = keyof typeof PAGINAS;

function paginaDoEndereco(): Pagina {
  const nome = window.location.hash.slice(1);
  return nome in PAGINAS ? (nome as Pagina) : "pedidos";
}

/** Painel da padaria: o que aparece depende do papel (a API confere de novo em cada chamada). */
export function App() {
  const [eu, setEu] = useState<EuAdmin | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const [pagina, setPagina] = useState<Pagina>(paginaDoEndereco);

  useEffect(() => {
    api<EuAdmin>("GET", "/eu")
      .then(setEu)
      .catch((erro: unknown) => {
        setFalha(erro instanceof ErroApi ? erro.message : "Sessão inválida.");
      });
    const aoMudarHash = () => {
      setPagina(paginaDoEndereco());
    };
    window.addEventListener("hashchange", aoMudarHash);
    return () => {
      window.removeEventListener("hashchange", aoMudarHash);
    };
  }, []);

  useEffect(() => {
    document.title = `${PAGINAS[pagina].titulo} · Painel · Panificadora Amparo`;
  }, [pagina]);

  if (falha) {
    return (
      <main className="painel painel--centro">
        <h1>Painel da Panificadora Amparo</h1>
        <p role="alert">{falha}</p>
        <p>Se você é da equipe, peça ao dono para liberar o seu e-mail em Ajustes.</p>
      </main>
    );
  }
  if (!eu) {
    return (
      <main className="painel painel--centro">
        <p role="status">Verificando acesso…</p>
      </main>
    );
  }

  const permitidas = (Object.keys(PAGINAS) as Pagina[]).filter(
    (p) => eu.papel === "dono" || !PAGINAS[p].soDono,
  );
  const atual = permitidas.includes(pagina) ? pagina : "pedidos";
  const { Componente } = PAGINAS[atual];

  return (
    <div className="painel">
      <header className="painel__topo nao-imprimir">
        <h1>Painel · Panificadora Amparo</h1>
        <p className="painel__usuario">
          {eu.email} · {eu.papel === "dono" ? "Dono" : "Cozinha"}
        </p>
        <nav aria-label="Seções do painel">
          <ul>
            {permitidas.map((p) => (
              <li key={p}>
                <a href={`#${p}`} aria-current={p === atual ? "page" : undefined}>
                  {PAGINAS[p].titulo}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="painel__conteudo">
        <Componente />
      </main>
    </div>
  );
}
