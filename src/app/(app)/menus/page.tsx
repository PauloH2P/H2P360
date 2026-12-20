import { exigir } from "@/lib/auth";
import { lerMenus } from "@/lib/dados/menus";
import { FormArea, FormItem } from "@/components/FormsMenu";
import { COLUNAS_ITEM } from "@/components/menu/colunas";

export default async function Menus() {
  await exigir("utilizadores", "gerir");
  const { areas, itens, daBD } = await lerMenus();
  const ordenadas = [...areas].sort((a, b) => a.ordem - b.ordem);
  const opcoes = ordenadas.map((a) => ({ codigo: a.codigo, rotulo: a.rotulo }));
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Menus</h1>
        <p className="mt-1 text-sm text-muted">
          Mude nomes, ordem e área dos submenus, esconda o que não quer mostrar e acrescente novos. As alterações aparecem logo para todos.
          Em «Quem vê» escolha os perfis que veem cada submenu; uma página pronta continua a exigir as permissões de Níveis de acesso. A ordem é crescente (10, 20, 30…).
        </p>
      </div>
      {!daBD && (
        <div className="cartao border-warning/40 bg-warning-tint text-sm text-warning">
          A tabela de menus ainda não existe nesta base de dados (migração 0008). Está a ver os menus de origem; ainda não é possível guardar.
        </div>
      )}
      {ordenadas.map((a) => (
        <section key={a.codigo} className="cartao space-y-2">
          <FormArea a={a} />
          <div className="mt-2 border-t border-line pt-1">
            <div className={`hidden gap-2 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted md:grid ${COLUNAS_ITEM}`}>
              <span>Submenu</span><span>Área</span><span>Abre a página</span><span title="Perfis que veem este submenu. A página continua a exigir as permissões de Níveis de acesso.">Quem vê</span><span>Ordem</span><span /><span />
            </div>
            {itens.filter((i) => i.area_codigo === a.codigo).sort((x, y) => x.ordem - y.ordem).map((i) => (
              <FormItem key={i.id} i={i} areas={opcoes} />
            ))}
            <div className="mt-2 rounded-md bg-surface-100 px-3">
              <FormItem areas={opcoes} areaPadrao={a.codigo} />
            </div>
          </div>
        </section>
      ))}
      <section className="cartao">
        <h2 className="mb-2 font-semibold">Nova área no topo</h2>
        <FormArea />
      </section>
    </div>
  );
}
