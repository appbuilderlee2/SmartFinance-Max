import { Delete, Check } from 'lucide-react';

interface NumPadProps {
  onKey: (key: string) => void;
  integerOnly: boolean;
}

export default function NumPad({ onKey, integerOnly }: NumPadProps) {
  return <div className="sf-number-grid grid grid-cols-4 gap-3 p-4 sf-surface border-t sf-divider">
    {['AC','⌫','÷','×','1','2','3','−','4','5','6','+','7','8','9','=','0','.','✓'].map(key =>
      <button key={key} type="button" disabled={integerOnly && key === '.'}
        aria-label={key === '⌫' ? '刪除一位' : key === '✓' ? '完成輸入' : undefined}
        onClick={() => onKey(key)}
        className={`sf-control flex items-center justify-center text-2xl font-medium active:opacity-70 disabled:opacity-30 ${key === '✓' ? 'col-span-2 bg-primary text-white' : '+−×÷='.includes(key) ? 'sf-operation' : ''}`}>
        {key === '⌫' ? <Delete size={23}/> : key === '✓' ? <Check size={29}/> : key}
      </button>)}
  </div>;
}
