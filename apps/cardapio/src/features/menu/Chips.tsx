import { useEffect, useRef } from "react";

interface Props {
  categorias: { slug: string; nome: string }[];
  ativa: string | null;
  aoEscolher: (slug: string) => void;
}

/** Categorias na horizontal, fixas no topo; a ativa acompanha a rolagem. */
export function Chips({ categorias, ativa, aoEscolher }: Props) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!ativa) return;
    const chip = ref.current?.querySelector<HTMLElement>(`[data-slug="${CSS.escape(ativa)}"]`);
    const trilho = ref.current;
    if (!chip || !trilho) return;
    const suave = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    trilho.scrollTo({ left: chip.offsetLeft - 16, behavior: suave ? "smooth" : "auto" });
  }, [ativa]);

  return (
    <nav ref={ref} className="chips" aria-label="Categorias do cardápio">
      {categorias.map((categoria) => (
        <a
          key={categoria.slug}
          href={`#${categoria.slug}`}
          data-slug={categoria.slug}
          className={`chip ${ativa === categoria.slug ? "chip--ativo" : ""}`}
          aria-current={ativa === categoria.slug ? "true" : undefined}
          onClick={(evento) => {
            evento.preventDefault();
            aoEscolher(categoria.slug);
          }}
        >
          {categoria.nome}
        </a>
      ))}
    </nav>
  );
}
