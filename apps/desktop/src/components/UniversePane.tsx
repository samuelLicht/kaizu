import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { backgroundStars } from "../lib/stars";

interface Props {
  widthPercent: number;
}

export function UniversePane({ widthPercent }: Props) {
  const { t } = useTranslation();
  const stars = useMemo(() => backgroundStars(140), []);
  return (
    <section
      className="universe"
      aria-label={t("universe.label")}
      style={{ flex: `0 0 ${widthPercent}%` }}
    >
      <svg className="universe-sky" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {stars.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="var(--u-text)" opacity={s.opacity} />
        ))}
      </svg>
      <div className="universe-empty">
        <h2>{t("universe.emptyTitle")}</h2>
        <p>{t("universe.emptyBody")}</p>
        <ul className="universe-legend" aria-hidden="true">
          <li>
            <span className="legend-dot" style={{ width: 12, height: 12 }} />
            Disciplina
          </li>
          <li>
            <span className="legend-dot" style={{ width: 8, height: 8 }} />
            Módulo
          </li>
          <li>
            <span className="legend-dot" style={{ width: 4, height: 4 }} />
            Concepto
          </li>
        </ul>
      </div>
    </section>
  );
}
