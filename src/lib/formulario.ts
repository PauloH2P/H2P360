"use client";

import { startTransition, type FormEvent } from "react";

/**
 * Envia o formulário para a ação sem o React o limpar no fim.
 * Com `<form action={...}>` o React 19 repõe os campos no fim de cada envio: as listas (select) voltavam
 * ao valor com que a página abriu, parecendo que a alteração não tinha ficado gravada.
 */
export function semReiniciar(acao: (dados: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const dados = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => acao(dados));
  };
}
