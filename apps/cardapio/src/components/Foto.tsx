interface Props {
  src: string | null;
  className?: string;
  /** Prioridade alta só para a primeira dobra (ex.: abertura). */
  prioridade?: boolean;
}

/** Foto real do produto; sem foto, um espaço com a espiga da marca (nada de imagem inventada). */
export function Foto({ src, className = "", prioridade = false }: Props) {
  return (
    <span className={`foto ${src ? "" : "foto--vazia"} ${className}`}>
      {src ? (
        <img
          src={src}
          alt=""
          loading={prioridade ? "eager" : "lazy"}
          decoding="async"
          fetchPriority={prioridade ? "high" : "auto"}
        />
      ) : (
        <img src="/img/marca/espiga.svg" alt="" className="foto__espiga" />
      )}
    </span>
  );
}
