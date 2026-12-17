import { useState } from 'react';
import { Card, Hint, TextInput } from '../../components/ui';

/**
 * Ячейка матрицы трафика. Если в ячейке 0, при получении фокуса поле
 * очищается, чтобы ввод нового числа не превращал «0» в «09».
 * Пока поле в фокусе, показываем собственный текст draft (а не число из
 * схемы) — так промежуточный ввод не затирается перерисовкой.
 */
function TrafficCellInput({ value, onChange }) {
    const [draft, setDraft] = useState(null);

    return (
        <TextInput
            type="number"
            min="0"
            step="any"
            value={draft !== null ? draft : value}
            onFocus={() => {
                if (Number(value) === 0) setDraft('');
            }}
            onChange={(event) => {
                const next = event.target.value;
                setDraft(next);
                onChange(next);
            }}
            onBlur={() => setDraft(null)}
        />
    );
}

/**
 * Карточка с матрицей трафика между всеми парами узлов.
 * Значение matrix[i][j] — интенсивность трафика от узла i к узлу j.
 * Матрица симметрична: редактирование ячейки (i, j) меняет также (j, i).
 * Диагональ — «—» (трафик узла сам в себя не считается).
 * onCellChange(i, j, value) вызывается при изменении любой ячейки.
 */
export default function TrafficMatrixCard({
    nodes = [],
    traffic = {},
    onCellChange,
}) {
    const { matrix = [], unit = 'Мбит/с' } = traffic;
    const n = nodes.length;

    if (n === 0) {
        return (
            <Card title="Матрица трафика">
                <Hint>В схеме нет узлов.</Hint>
            </Card>
        );
    }

    return (
        <Card title="Матрица трафика">
            <Hint>
                Единица измерения: {unit}. Матрица симметрична — изменение
                ячейки (i, j) применяется также к (j, i). Диагональ — «—».
            </Hint>
            <table className="traffic-matrix">
                <thead>
                    <tr>
                        <th className="tm__corner" />
                        {nodes.map((_, j) => (
                            <th key={j} className="tm__head">
                                {nodes[j].name || `УК${j + 1}`}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {nodes.map((_, i) => (
                        <tr key={i}>
                            <th className="tm__rowhead">
                                {nodes[i].name || `УК${i + 1}`}
                            </th>
                            {nodes.map((_, j) => {
                                if (i === j) {
                                    return (
                                        <td key={j} className="tm__cell tm__diag">
                                            —
                                        </td>
                                    );
                                }
                                const value = matrix[i]?.[j] ?? 0;
                                return (
                                    <td key={j} className="tm__cell">
                                        <TrafficCellInput
                                            value={value}
                                            onChange={(next) =>
                                                onCellChange(i, j, next)
                                            }
                                        />
                                    </td>
                                );
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
        </Card>
    );
}
