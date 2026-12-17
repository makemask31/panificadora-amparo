import type { Papel } from "@amparo/shared";

export interface UsuarioAdmin {
  email: string;
  /** Preenchido pelo `exigirPapel` (tabela usuarios_admin); vazio antes dele. */
  papel?: Papel;
}

export interface AppEnv {
  Bindings: Env;
  Variables: {
    usuarioAdmin: UsuarioAdmin;
    /** Preenchido pelo `exigirCliente` (área do cliente). */
    clienteId: number;
  };
}
