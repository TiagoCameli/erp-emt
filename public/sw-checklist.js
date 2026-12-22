/*
 * Service worker dos formulários da frota (checklist e abastecimento), registrado por
 * public/checklist.html (escopo /checklist) e public/abastecimento.html (escopo /abastecimento).
 *
 * Faz uma coisa só: o QR da máquina abrir o formulário sem sinal, desde que o
 * celular já tenha aberto /checklist uma vez com internet.
 * - Página do formulário: rede primeiro; guarda a última resposta boa. Sem rede,
 *   devolve a guardada.
 * - O resto passa direto. O formulário não fala com o banco.
 *
 * Mudou este arquivo? Suba a VERSAO: é ela que apaga o cache velho.
 */
const VERSAO = "v2";
const CACHE = `erp-checklist-${VERSAO}`;
const PAGINAS = ["/checklist", "/abastecimento"];

self.addEventListener("install", (evento) => {
  self.skipWaiting();
  evento.waitUntil(
    caches
      .open(CACHE)
      .then((c) => Promise.all(PAGINAS.map((p) => c.add(p).catch(() => {}))))
      .catch(() => {}),
  );
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nomes) =>
        Promise.all(
          nomes
            .filter((n) => n.startsWith("erp-checklist-") && n !== CACHE)
            .map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (evento) => {
  const req = evento.request;
  if (req.method !== "GET" || req.mode !== "navigate") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const pagina = url.pathname.replace(/\.html$/, "");
  if (!PAGINAS.includes(pagina)) return;
  evento.respondWith(
    fetch(req)
      .then((resp) => {
        if (resp.ok) {
          const copia = resp.clone();
          caches.open(CACHE).then((c) => c.put(pagina, copia));
        }
        return resp;
      })
      .catch(() =>
        caches.match(pagina).then(
          (guardada) =>
            guardada ||
            new Response(
              '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><p style="font-family:system-ui;padding:24px">Sem sinal. Abra o formulário uma vez com internet neste celular para ele funcionar sem sinal depois.</p>',
              { headers: { "Content-Type": "text/html; charset=utf-8" } },
            ),
        ),
      ),
  );
});
