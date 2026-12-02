"""
Real system resource metrics via psutil — actual RSS memory and CPU% of this
backend process and, if found, the Ollama process. Nothing here is estimated
or simulated: every number is read directly from the OS.
"""
from __future__ import annotations

import psutil

_this_process = psutil.Process()


def _find_ollama_processes() -> list[psutil.Process]:
    """Ollama's actual model weights live in a child `llama-server` process
    spawned from inside the Ollama install dir, not in `ollama serve` itself
    — so match on the executable path, not just the process name, and sum
    across every matching process to get the real total."""
    found = []
    # Ask process_iter for exe up front: it returns None (instead of raising)
    # for processes we can't inspect, which is most system processes on
    # Windows, and avoids a second per-process syscall every heartbeat.
    for proc in psutil.process_iter(["pid", "name", "exe"]):
        try:
            name = (proc.info.get("name") or "").lower()
            exe = (proc.info.get("exe") or "").lower()
        except (psutil.AccessDenied, psutil.NoSuchProcess, psutil.ZombieProcess):
            continue
        if "ollama" in name or "ollama" in exe or "llama-server" in name:
            found.append(proc)
    return found


def snapshot() -> dict:
    """Real, directly-measured system stats — no fabricated numbers."""
    vm = psutil.virtual_memory()
    backend_mem = _this_process.memory_info()
    backend_cpu = _this_process.cpu_percent(interval=None)

    ollama_procs = _find_ollama_processes()
    ollama_rss_mb = None
    ollama_cpu = None
    if ollama_procs:
        total_rss = 0
        total_cpu = 0.0
        for proc in ollama_procs:
            try:
                total_rss += proc.memory_info().rss
                total_cpu += proc.cpu_percent(interval=None)
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                continue
        ollama_rss_mb = round(total_rss / (1024 * 1024))
        ollama_cpu = round(total_cpu, 1)

    return {
        "backend_rss_mb": round(backend_mem.rss / (1024 * 1024)),
        "backend_cpu_pct": backend_cpu,
        "ollama_rss_mb": ollama_rss_mb,
        "ollama_cpu_pct": ollama_cpu,
        "ollama_process_count": len(ollama_procs),
        "system_mem_used_pct": vm.percent,
        "system_mem_total_gb": round(vm.total / (1024 ** 3), 1),
        "system_mem_available_gb": round(vm.available / (1024 ** 3), 1),
        "cpu_count": psutil.cpu_count(logical=True),
    }
