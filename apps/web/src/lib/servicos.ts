import { servicosDaLoja } from "@petsystem/contracts";
import { useSession } from "@/lib/session";

/** Serviços da loja de quem está logado. Enquanto os dados não chegam, nada é escondido. */
export function useServicos(): { creche: boolean; hotel: boolean; banho: boolean } {
  let types: readonly string[] | undefined;
  try {
    // O cartão de regras também é usado sem sessão (testes e prévias): aí nada é escondido.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    types = useSession().me?.shop?.businessTypes;
  } catch {
    types = undefined;
  }
  return types ? servicosDaLoja(types) : { creche: true, hotel: true, banho: true };
}
