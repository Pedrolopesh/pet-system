# ADR 0003: PET-26 fechado como duplicado do PET-88

**Status:** aceito (21/12/2026)

**Contexto.** O PET-26 (PET-5A) era a parte da API do orçamento e do pedido de reserva do tutor. Esse escopo já está todo no PET-88.

**Decisão.** O PET-26 fecha como duplicado do PET-88 e não recebe código nem migration. O PET-88 é a fonte única de orçamento, reserva, estados (pendente, confirmado e recusado, sem contraproposta), transporte (uma ida e volta pela estadia) e vaga (o pedido não segura vaga; ela é revalidada na confirmação).

**Consequências.** Se o PET-88 for fechado ou perder escopo, o PET-26 é reaberto e a ligação entre os cards é registrada.
