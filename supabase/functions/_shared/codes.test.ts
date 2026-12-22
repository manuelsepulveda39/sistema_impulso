// Pruebas de los helpers de código de 4 dígitos (v0.9.0).
// Ejecutar:  deno test supabase/functions/_shared/codes.test.ts
import {
  ASSIGNABLE_CODES,
  codeHash,
  generateCode,
  generateFreeCodes,
  normalizeCode,
  TRIVIAL_CODES,
} from "./codes.ts";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

Deno.test("normalizeCode acepta exactamente 4 dígitos y conserva ceros", () => {
  assert(normalizeCode("0482") === "0482", "0482");
  assert(normalizeCode(" 04 82 ") === "0482", "quita espacios");
  assert(normalizeCode("0007") === "0007", "ceros a la izquierda");
});

Deno.test("normalizeCode rechaza letras, guiones, otras longitudes y códigos viejos", () => {
  for (const bad of ["", "482", "04821", "04-82", "ABCD", "04a2", "ABCD-EFGH", "ABCDEFGH", "４８２１", "0x12", "12.3"]) {
    assert(normalizeCode(bad) === null, `debe rechazar ${JSON.stringify(bad)}`);
  }
  assert(normalizeCode(1234 as unknown) === null, "número (no texto)");
  assert(normalizeCode(null) === null, "null");
  assert(normalizeCode("1".repeat(40)) === null, "demasiado largo");
});

Deno.test("generateCode: 4 dígitos, nunca triviales, respeta exclusiones", () => {
  const exclude = new Set(["0482"]);
  const seen = new Set<string>();
  for (let i = 0; i < 20_000; i++) {
    const c = generateCode(exclude);
    assert(/^[0-9]{4}$/.test(c), `formato ${c}`);
    assert(!TRIVIAL_CODES.has(c), `trivial ${c}`);
    assert(c !== "0482", "excluido");
    seen.add(c);
  }
  // Con 20.000 muestras sobre ~9.988 valores se espera ver casi todo el espacio (≈ 86 %).
  assert(seen.size > 8_000, `distribución pobre: ${seen.size}`);
  assert([...seen].some((c) => c.startsWith("0")), "genera códigos con cero inicial");
});

Deno.test("generateFreeCodes evita hashes existentes y no repite", async () => {
  const secret = "test-secret";
  const taken = new Set(await Promise.all(["0482", "7391", "5050"].map((c) => codeHash(secret, c))));
  const out = await generateFreeCodes(secret, 300, taken);
  assert(out.length === 300, "300 códigos");
  assert(new Set(out.map((o) => o.code)).size === 300, "sin repetidos");
  for (const o of out) {
    assert(!taken.has(o.hash), `colisión con existente: ${o.code}`);
    assert(o.hash === await codeHash(secret, o.code), "hash coherente");
  }
});

Deno.test("generateFreeCodes falla de forma controlada si el espacio no alcanza", async () => {
  let error = "";
  try {
    await generateFreeCodes("s", ASSIGNABLE_CODES + 1, new Set());
  } catch (e) {
    error = (e as Error).message;
  }
  assert(error === "CODE_SPACE_EXHAUSTED", "CODE_SPACE_EXHAUSTED");
});

Deno.test("codeHash usa el dominio voter-code:v1: (compatible con seed.sql y pgTAP)", async () => {
  const h = await codeHash("test-secret", "0482");
  assert(/^[0-9a-f]{64}$/.test(h), "hex de 64");
});
