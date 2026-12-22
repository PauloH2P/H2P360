"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import jsQR from "jsqr";
import { identificarQr } from "@/app/(app)/fluxo-acoes";

/** Lê um QR code com a câmara (ou um código escrito à mão) e abre a ficha da ferramenta ou viatura. */
export function LeitorQr() {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const ocupado = useRef(false);
  const [ativo, setAtivo] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const identificar = useCallback(async (texto: string) => {
    if (ocupado.current) return;
    ocupado.current = true;
    setMsg("A procurar…");
    const r = await identificarQr(texto).catch(() => ({ erro: "Sem ligação. Tente de novo.", href: undefined }));
    if (r.href) return router.push(r.href);
    setMsg(r.erro ?? "Não encontrado.");
    ocupado.current = false;
  }, [router]);

  useEffect(() => {
    if (!ativo) return;
    let parado = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ultimo = "";
    const tela = document.createElement("canvas");
    const ctx = tela.getContext("2d", { willReadFrequently: true });
    const ler = async () => {
      const v = video.current;
      if (parado) return;
      if (v && ctx && v.videoWidth) {
        const escala = Math.min(1, 640 / v.videoWidth);
        tela.width = v.videoWidth * escala; tela.height = v.videoHeight * escala;
        ctx.drawImage(v, 0, 0, tela.width, tela.height);
        const qr = jsQR(ctx.getImageData(0, 0, tela.width, tela.height).data, tela.width, tela.height);
        // O mesmo código que já falhou não volta a ser procurado enquanto estiver à frente da câmara.
        if (qr?.data && qr.data !== ultimo) { ultimo = qr.data; await identificar(qr.data); }
      }
      timer = setTimeout(ler, 200);
    };
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (parado) return stream.getTracks().forEach((t) => t.stop());
        video.current!.srcObject = stream;
        await video.current!.play();
        void ler();
      } catch {
        if (!parado) { setAtivo(false); setMsg("Não foi possível abrir a câmara. Autorize a câmara no browser ou escreva o código."); }
      }
    })();
    return () => { parado = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [ativo, identificar]);

  return (
    <div className="max-w-md space-y-4">
      {ativo ? (
        <div className="space-y-2">
          <video ref={video} playsInline muted className="w-full rounded-md border border-line bg-ink" />
          <button type="button" className="btn-sec" onClick={() => setAtivo(false)}>Parar câmara</button>
        </div>
      ) : <button type="button" className="btn" onClick={() => { setMsg(null); setAtivo(true); }}>Abrir câmara</button>}
      {msg && <p className="text-sm" role="status">{msg}</p>}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void identificar(String(new FormData(e.currentTarget).get("codigo") ?? "")); }}>
        <input name="codigo" required maxLength={100} className="campo" placeholder="N.º inventário, série ou matrícula" aria-label="Código" />
        <button className="btn-sec">Procurar</button>
      </form>
    </div>
  );
}
