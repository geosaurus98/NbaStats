// A switch between two or three takes on one subject inside a tab, kept in the
// address (?view=…) so each can be linked. The first is the default.
import { useSearchParams } from 'react-router-dom';

export interface View<T extends string> {
  id: T;
  label: string;
}

export function usePageView<T extends string>(views: readonly View<T>[]): T {
  const [params] = useSearchParams();
  return views.find((v) => v.id === params.get('view'))?.id ?? views[0].id;
}

export function ViewSwitch<T extends string>({ views, label }: { views: readonly View<T>[]; label: string }) {
  const [params, setParams] = useSearchParams();
  const active = usePageView(views);
  const show = (id: T) => {
    const next = new URLSearchParams(params);
    if (id === views[0].id) next.delete('view');
    else next.set('view', id);
    setParams(next, { replace: true });
  };
  return (
    <div className="segmented view-switch" role="group" aria-label={label}>
      {views.map((v) => (
        <button key={v.id} className={v.id === active ? 'active' : ''} aria-pressed={v.id === active} onClick={() => show(v.id)}>{v.label}</button>
      ))}
    </div>
  );
}
