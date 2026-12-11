export function IconeSacola() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="icone">
      <path d="M5 8h14l-1.2 12H6.2Z" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2" />
    </svg>
  );
}

export function IconePlay() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="icone icone--cheio">
      <path d="M8 5v14l11-7Z" />
    </svg>
  );
}

export function IconePausa() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="icone icone--cheio">
      <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
    </svg>
  );
}

export function IconeSom({ ligado }: { ligado: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="icone">
      <path d="M4 9v6h4l5 4V5L8 9Z" />
      {ligado ? (
        <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" />
      ) : (
        <path d="m17 9 5 6M22 9l-5 6" />
      )}
    </svg>
  );
}
