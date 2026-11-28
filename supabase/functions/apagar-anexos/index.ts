// O documento da correção é apagado 30 dias depois da resposta (LGPD; decisão do presidente de 25/11/2026, rodada 35).
//
// Roda no Supabase (Edge Functions, Deno), uma vez por dia (pg_cron + pg_net, como a enviar-avisos). A rotina inteira
// (o que apagar, o Storage, a marca no banco e o aviso da falha) está em rotina.ts, que tem teste no Node; aqui só se
// ligam os segredos e o cliente do Supabase.
//
// Segredos (nunca no repositório; ficam em Supabase › Edge Functions › Secrets):
//   APAGAR_SEGREDO   uma senha longa, que o agendamento manda no cabeçalho x-comep-apagar
// O Supabase já dá SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY a toda função.
// Para ligar: scripts/ligar-apagar-anexos.mjs (o roteiro está em docs/lancamento.md).

import { createClient } from 'npm:@supabase/supabase-js@2.119.0'
import { atenderPedido } from './rotina.ts'

Deno.serve((pedido: Request) =>
  atenderPedido(pedido, {
    segredo: Deno.env.get('APAGAR_SEGREDO') ?? '',
    banco: () => {
      const url = Deno.env.get('SUPABASE_URL')
      const chaveSecreta = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
      if (!url || !chaveSecreta) return null
      return createClient(url, chaveSecreta, { auth: { persistSession: false, autoRefreshToken: false } })
    },
  }),
)
