import { useTheme } from '../context/ThemeContext';
import './ThemeToggle.css';

interface Props {
  compact?: boolean;
  floating?: boolean;
}

export default function ThemeToggle({ compact = false, floating = false }: Props) {
  const { tema, toggleTema } = useTheme();
  const etiqueta =
    tema === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';

  return (
    <button
      type="button"
      className={`theme-toggle ${compact ? 'compact' : ''} ${floating ? 'floating' : ''}`.trim()}
      onClick={toggleTema}
      title={etiqueta}
      aria-label={etiqueta}
    >
      <i
        className={`bi ${tema === 'dark' ? 'bi-sun' : 'bi-moon-stars'}`}
        aria-hidden="true"
      ></i>
      {!compact && (
        <span className="theme-toggle-text">
          {tema === 'dark' ? 'MODO CLARO' : 'MODO OSCURO'}
        </span>
      )}
    </button>
  );
}
