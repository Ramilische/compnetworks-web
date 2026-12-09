import { Card, Hint, TextInput } from '../../components/ui';

/**
 * Карточка с матрицей трафика между всеми парами узлов.
 * Izznaчение matrix[i][j] — интенсивность трафика от узла i к узлу j.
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
                                        <TextInput
                                            type="number"
                                            min="0"
                                            step="any"
                                            value={value}
                                            onChange={(e) =>
                                                onCellChange(i, j, e.target.value)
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
