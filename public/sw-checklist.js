/*
 * Service worker do formulário de checklist da frota (escopo /checklist).
 * Registrado pela própria public/checklist.html.
 *
 * Faz uma coisa só: o QR da máquina abrir o formulário sem sinal, desde que o
 * celular já tenha aberto /checklist uma vez com internet.
 * - Página do formulário: rede primeiro; guarda a última resposta boa. Sem rede,
 *   devolve a guardada.
 * - O resto passa direto. O formulário não fala com o banco.
 *
 * Mudou este arquivo? Suba a VERSAO: é ela que apaga o cache velho.
 */
const VERSAO = "v1";
const CACHE = `erp-checklist-${VERSAO}`;
const PAGINA = "/checklist";

self.addEventListener("install", (evento) => {
  self.skipWaiting();
  evento.waitUntil(
    caches.open(CACHE).then((c) => c.add(PAGINA)).catch(() => {}),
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
  if (url.pathname !== "/checklist" && url.pathname !== "/checklist.html") return;
  evento.respondWith(
    fetch(req)
      .then((resp) => {
        if (resp.ok) {
          const copia = resp.clone();
          caches.open(CACHE).then((c) => c.put(PAGINA, copia));
        }
        return resp;
      })
      .catch(() =>
        caches.match(PAGINA).then(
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
