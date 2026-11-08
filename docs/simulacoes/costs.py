"""Simulações de custo do Doable. Preços oficiais consultados em 2026-11-08 (USD por MTok)."""

M = 1_000_000

# input, cache_read, cache_write_5m, output ; long = tier acima de 100k (só Haiku 5.5)
PRICES = {
    "haiku-5.5": dict(i=0.10, r=0.01, w=0.125, o=0.50,
                      long=dict(i=0.50, r=0.05, w=0.625, o=2.50), long_at=100_000),
    "sonnet-5.5": dict(i=2.00, r=0.10, w=2.50, o=10.00),
    "opus-5.5": dict(i=4.00, r=0.20, w=5.00, o=20.00),
    "gpt-6-luna": dict(i=0.10, r=0.01, w=0.10, o=0.50),        # sem prêmio de escrita
    "gemini-3.5-flash-lite": dict(i=0.30, r=0.03, w=0.30, o=2.50),
}


def call_cost(model, inp, out, read=0, write=0):
    """inp = tokens não cacheados; read/write = tokens lidos/gravados no cache."""
    p = PRICES[model]
    total_prompt = inp + read + write
    if "long" in p and total_prompt > p["long_at"]:
        p = p["long"]
    return (inp * p["i"] + read * p["r"] + write * p["w"] + out * p["o"]) / M


# Cada cenário: lista de chamadas (prompt_total, output, cached_prefix_read, cache_write)
# output já inclui raciocínio (cobrado como saída).
def s0_golpe():
    # system 1200 + mensagem 400 + sinais determinísticos 300; saída 300 visível + 500 raciocínio
    return [dict(prompt=1900, out=800, read=1200, write=0)]


def s1_planilha():
    # call 1 planeja análises sobre o perfil; call 2 escreve o relatório com os resultados calculados
    return [
        dict(prompt=1500 + 4000, out=400 + 800, read=1500, write=4000),
        dict(prompt=1500 + 4000 + 3000, out=1200 + 1000, read=5500, write=3000),
    ]


def s2_pc():
    # system+instruções 2500 (estável) + dados do agenticdisk 5000; saída 1500 + 1000 raciocínio
    return [dict(prompt=7500, out=2500, read=2500, write=0)]


def s3_agente(turns=8):
    # prefixo estável (6 ferramentas + system) 4000, contexto inicial 2000,
    # cada volta acrescenta 300 (fala/tool call) + 1200 (resultado). Saída 1000/volta com raciocínio.
    calls = []
    for t in range(turns):
        prompt = 6000 + 1500 * t
        if t == 0:
            calls.append(dict(prompt=prompt, out=1000, read=4000, write=2000))
        else:
            calls.append(dict(prompt=prompt, out=1000, read=6000 + 1500 * (t - 1), write=1500))
    return calls


def s4_longa(turns=20):
    # documento/contexto de 80k + prefixo 4k, cresce 2000/volta, saída 1500/volta
    calls = []
    for t in range(turns):
        prompt = 84000 + 2000 * t
        if t == 0:
            calls.append(dict(prompt=prompt, out=1500, read=4000, write=80000))
        else:
            calls.append(dict(prompt=prompt, out=1500, read=84000 + 2000 * (t - 1), write=2000))
    return calls


SCEN = {
    "S0 Verificar golpe (1 chamada)": s0_golpe,
    "S1 Planilha simples (workflow, 2 chamadas)": s1_planilha,
    "S2 Analisar meu PC (workflow, 1 chamada)": s2_pc,
    "S3 Agente multi-ferramenta (8 voltas)": s3_agente,
    "S4 Tarefa longa, contexto extenso (20 voltas, 80k)": s4_longa,
}


def scen_cost(fn, model, cached):
    total = 0.0
    tin = tout = 0
    for c in fn():
        tin += c["prompt"]
        tout += c["out"]
        if cached:
            unc = c["prompt"] - c["read"] - c["write"]
            total += call_cost(model, unc, c["out"], c["read"], c["write"])
        else:
            total += call_cost(model, c["prompt"], c["out"])
    return total, tin, tout


def main():
    models = ["haiku-5.5", "sonnet-5.5", "opus-5.5", "gpt-6-luna", "gemini-3.5-flash-lite"]
    print("## Custo por execução (USD)\n")
    print("| Cenário | tokens in | tokens out | " + " | ".join(models) + " |")
    print("|---|---|---|" + "---|" * len(models))
    per = {}
    for name, fn in SCEN.items():
        cells = []
        for m in models:
            nc, tin, tout = scen_cost(fn, m, False)
            c, _, _ = scen_cost(fn, m, True)
            per[(name, m)] = (nc, c)
            cells.append(f"{c:.4f} ({nc:.4f})")
        print(f"| {name} | {tin:,} | {tout:,} | " + " | ".join(cells) + " |")
    print("\nformato: com cache (sem cache)\n")

    # políticas de roteamento
    keys = list(SCEN)
    policies = {
        "A ingênua: tudo Sonnet 5.5, sem cache": {k: ("sonnet-5.5", False) for k in keys},
        "B tudo Haiku 5.5, com cache": {k: ("haiku-5.5", True) for k in keys},
        "C roteada (recomendada)": {
            keys[0]: ("haiku-5.5", True), keys[1]: ("haiku-5.5", True), keys[2]: ("haiku-5.5", True),
            keys[3]: ("mix", True), keys[4]: ("sonnet-5.5", True),
        },
    }

    def cost_under(policy, k):
        m, cached = policy[k]
        if m == "mix":  # 80% Haiku, 20% escalado para Sonnet
            return 0.8 * scen_cost(SCEN[k], "haiku-5.5", cached)[0] + 0.2 * scen_cost(SCEN[k], "sonnet-5.5", cached)[0]
        return scen_cost(SCEN[k], m, cached)[0]

    profiles = {
        "típico": [8, 2, 2, 2, 0.5],
        "pesado": [20, 8, 4, 10, 4],
    }
    print("## Custo de modelo por usuário ativo por mês (USD)\n")
    print("| Política | típico | pesado | média (85% típico / 15% pesado) |")
    print("|---|---|---|---|")
    avg = {}
    for pname, pol in policies.items():
        vals = {}
        for prof, counts in profiles.items():
            vals[prof] = sum(n * cost_under(pol, k) for n, k in zip(counts, keys))
        a = 0.85 * vals["típico"] + 0.15 * vals["pesado"]
        avg[pname] = a
        print(f"| {pname} | {vals['típico']:.3f} | {vals['pesado']:.3f} | {a:.3f} |")

    print("\nperfis (execuções/mês: golpe, planilha, PC, agente, longa):", profiles)

    # infra mensal (preços verificados em 2026-11-08)
    infra = {
        100: dict(gateway=2 * 3.69, db=0.0, r2=0.0),
        1000: dict(gateway=2 * 3.69, db=25.0, r2=0.0),
        10000: dict(gateway=2 * 13.39, db=25.0, r2=0.0),
    }
    print("\n## Totais mensais por MAU (USD)\n")
    print("| MAU | infra | modelo A | modelo B | modelo C | total C | custo C por usuário |")
    print("|---|---|---|---|---|---|---|")
    pn = list(policies)
    for mau, inf in infra.items():
        it = sum(inf.values())
        a, b, c = (avg[p] * mau for p in pn)
        print(f"| {mau:,} | {it:.2f} | {a:,.2f} | {b:,.2f} | {c:,.2f} | {it + c:,.2f} | {(it + c) / mau:.4f} |")

    # haiku long-context trap
    print("\n## Armadilha do Haiku >100k (S4)\n")
    for m in ["haiku-5.5", "sonnet-5.5"]:
        print(m, "com cache:", round(scen_cost(s4_longa, m, True)[0], 4), "sem cache:", round(scen_cost(s4_longa, m, False)[0], 4))
    short = lambda: [dict(prompt=60000 + 2000 * t, out=1500, read=(4000 if t == 0 else 60000 + 2000 * (t - 1)), write=(56000 if t == 0 else 2000)) for t in range(20)]
    print("haiku, mesmo S4 com contexto 60k (fica <100k por mais voltas):", round(scen_cost(short, "haiku-5.5", True)[0], 4))

    # web search como ferramenta remota
    print("\n## Ferramenta remota: busca web a $10/1000")
    print("comparar preços com 5 buscas:", 5 * 10 / 1000, "USD só em buscas, vs S1 com Haiku:", round(scen_cost(s1_planilha, "haiku-5.5", True)[0], 4))


main()
