import json, sys, time, urllib.request

URL = "http://127.0.0.1:1234/v1/chat/completions"
MODEL = sys.argv[1] if len(sys.argv) > 1 else "qwen3.6-35b-a3b"

tools = [
    {"type": "function", "function": {
        "name": "mcp_list_installed",
        "description": "Lista os servidores MCP já instalados no computador do usuário.",
        "parameters": {"type": "object", "properties": {}, "required": []}}},
    {"type": "function", "function": {
        "name": "mcp_install",
        "description": "Instala um servidor MCP pelo nome do pacote.",
        "parameters": {"type": "object", "properties": {
            "package": {"type": "string", "description": "Nome do pacote, ex. @doable/disk-mcp"}},
            "required": ["package"]}}},
    {"type": "function", "function": {
        "name": "disk_usage",
        "description": "(Do MCP @doable/disk-mcp) Retorna o espaço usado e livre de cada disco e as maiores pastas.",
        "parameters": {"type": "object", "properties": {
            "drive": {"type": "string", "description": "Letra do disco, ex. C"}},
            "required": ["drive"]}}},
]

fake = {
    "mcp_list_installed": lambda a: {"installed": ["@doable/browser-mcp"]},
    "mcp_install": lambda a: {"ok": True, "package": a.get("package")},
    "disk_usage": lambda a: {"drive": a.get("drive", "C"), "total_gb": 953, "free_gb": 41,
        "largest": [{"path": "C:\\Users\\bruno\\AppData\\Local\\Temp", "gb": 38.2},
                    {"path": "C:\\Users\\bruno\\Downloads", "gb": 61.5},
                    {"path": "C:\\Windows\\SoftwareDistribution\\Download", "gb": 9.4}]},
}

messages = [
    {"role": "system", "content": "Você é o agente do Doable. Responda em português simples, para alguém leigo. Use as ferramentas; nunca invente dados."},
    {"role": "user", "content": "Ação: Analisar meu PC.\nAntes de começar, verifique se o MCP @doable/disk-mcp está instalado e instale se não estiver. Depois veja o disco C e me diga, em até 5 linhas, o que está ocupando espaço e o que é seguro limpar. Não apague nada."},
]

def call(msgs):
    body = json.dumps({"model": MODEL, "messages": msgs, "tools": tools, "temperature": 0.6}).encode()
    req = urllib.request.Request(URL, body, {"Content-Type": "application/json"})
    t = time.time()
    with urllib.request.urlopen(req, timeout=600) as r:
        data = json.load(r)
    return data, time.time() - t

total_t = 0
for turn in range(1, 7):
    data, dt = call(messages)
    total_t += dt
    msg = data["choices"][0]["message"]
    u = data.get("usage", {})
    stats = data.get("stats", {})
    tps = stats.get("tokens_per_second")
    print(f"--- volta {turn}: {dt:.1f}s, prompt {u.get('prompt_tokens')} / saída {u.get('completion_tokens')} tokens" + (f", {tps:.1f} tok/s" if tps else ""))
    if msg.get("reasoning_content"):
        print(f"  [raciocínio: {len(msg['reasoning_content'])} caracteres]")
    messages.append({k: v for k, v in msg.items() if k in ("role", "content", "tool_calls")})
    calls = msg.get("tool_calls") or []
    if not calls:
        print("RESPOSTA FINAL:\n" + (msg.get("content") or "").strip())
        break
    for c in calls:
        name = c["function"]["name"]
        args = json.loads(c["function"]["arguments"] or "{}")
        print(f"  chamou {name}({json.dumps(args, ensure_ascii=False)})")
        result = fake[name](args) if name in fake else {"error": "ferramenta desconhecida"}
        messages.append({"role": "tool", "tool_call_id": c["id"], "content": json.dumps(result, ensure_ascii=False)})
print(f"=== total {total_t:.1f}s")
