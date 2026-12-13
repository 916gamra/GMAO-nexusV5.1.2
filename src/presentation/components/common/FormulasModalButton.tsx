import FxFormulaIcon from './icons/FxFormulaIcon';
import Action3DButton from './Action3DButton';

/**
 * FormulasModalButton — Standardized 3D Excel Formulas Circular Trigger Button
 * Displays the professional Excel 'fx' icon with green 'f' and black 'x'.
 * Enforces Excel emerald green theme for border, hover state, and shadows across all pages.
 * 
 * @param {Object} props
 * @param {function} props.onClick - Function to open the Excel formulas modal
 * @param {string} [props.title="Formules Excel (Miroir GMAO)"] - Tooltip text
 * @param {string} [props.color] - Optional color (defaults and locks to emerald)
 * @param {string} [props.className=""] - Extra CSS classes
 */
function NeutralFxFormulaIcon(props: any) {
  return <FxFormulaIcon colorF="currentColor" colorX="currentColor" {...props} />;
}

export default function FormulasModalButton({
  onClick,
  title = "Formules Excel (Miroir GMAO)",
  color = "emerald",
  className = "",
}: {
  onClick: () => void;
  title?: string;
  color?: string;
  className?: string;
}) {
  const isNeutral = color === "neutral";
  return (
    <Action3DButton
      variant="circle"
      color={isNeutral ? "neutral" : "emerald"}
      icon={isNeutral ? NeutralFxFormulaIcon : FxFormulaIcon}
      onClick={onClick}
      title={title}
      ariaLabel="Afficher les formules Excel"
      className={
        isNeutral
          ? className.trim()
          : `hover:border-emerald-400 hover:bg-emerald-50/80 hover:shadow-[0_4px_14px_rgba(16,185,129,0.22)] active:border-emerald-500 ${className}`.trim()
      }
    />
  );
}
