import { createClient } from 'npm:@supabase/supabase-js@2';
import { json } from '../_shared/http.ts';
import { logAdminAction, prescriptionLocation, prescriptionReferences, takeRateLimit } from '../_shared/counter-security.ts';

// Apaga os orçamentos que não viraram pedido, com os arquivos, na data apagar_em (6 meses depois do envio).
// Quem chama é a rotina diária do GitHub, sem senha: a função não recebe nenhum dado e só apaga o que o banco
// já marcou como vencido, então uma chamada de fora não muda o resultado. A resposta não traz números nem
// nomes, porque os registros do GitHub são públicos. Cada exclusão fica no registro de ações, só com o número.
const BATCH = 100;

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'request_not_allowed' }, 405);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const allowed = await takeRateLimit(admin, 'limpeza-orcamentos', 'geral', 12, 86400);
    if (allowed === null) return json({ error: 'cleanup_unavailable' }, 503);
    if (!allowed) return json({ error: 'too_many_requests' }, 429);

    const now = new Date().toISOString();
    const { data: due, error } = await admin.from('solicitacoes').select('id,arquivo_url')
      .is('virou_pedido_em', null).lte('apagar_em', now).order('apagar_em').limit(BATCH);
    if (error) return json({ error: 'cleanup_unavailable' }, 503);

    let failed = 0;
    for (const request of due || []) {
      const references = prescriptionReferences(request.arquivo_url);
      const paths = references.map(reference => prescriptionLocation(reference, Deno.env.get('SUPABASE_URL')!)?.path);
      // Endereço de arquivo desconhecido: não apaga a linha, para o arquivo não ficar perdido no armazenamento.
      if (paths.some(path => !path)) { failed += 1; console.error('cleanup_unknown_file', request.id); continue; }
      if (paths.length) {
        const { error: fileError } = await admin.storage.from('receitas-privadas').remove(paths as string[]);
        if (fileError) { failed += 1; console.error('cleanup_file_failed', request.id); continue; }
      }
      const { data: removed, error: rowError } = await admin.from('solicitacoes').delete()
        .eq('id', request.id).is('virou_pedido_em', null).lte('apagar_em', now).select('id');
      if (rowError) { failed += 1; console.error('cleanup_row_failed', request.id); continue; }
      if (removed?.length) await logAdminAction(admin, 'Limpeza automática', 'auto_delete_request', request.id, { files: paths.length });
    }
    return failed ? json({ error: 'cleanup_incomplete' }, 500) : json({ ok: true });
  } catch {
    return json({ error: 'cleanup_unavailable' }, 500);
  }
});
