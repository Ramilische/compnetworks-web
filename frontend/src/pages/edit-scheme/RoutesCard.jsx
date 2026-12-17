import { Alert, Button, Card, DataTable, Hint } from '../../components/ui';

// Сколько недостижимых пар показывать в предупреждении, прежде чем свернуть список
const UNREACHABLE_LIMIT = 10;

/** Имя узла для отображения (с запасным «УКn», если имя пустое). */
const nodeLabel = (node, index) => node?.name || `УК${index + 1}`;

/** Строка со списком недостижимых пар: «УК1 → УК2, … и ещё k». */
function formatUnreachable(unreachable, nodes) {
    const shown = unreachable
        .slice(0, UNREACHABLE_LIMIT)
        .map(({ from, to }) => `${nodeLabel(nodes[from], from)} → ${nodeLabel(nodes[to], to)}`);
    const rest = unreachable.length - shown.length;
    return rest > 0 ? `${shown.join(', ')} и ещё ${rest}` : shown.join(', ');
}

/**
 * Карточка «Маршруты»: кнопка расчёта кратчайших маршрутов между всеми
 * парами узлов и таблица результатов.
 *
 * result — результат computeRoutes (или null); stale — схема изменилась
 * после расчёта, поэтому результат скрыт; error — текст ошибки расчёта.
 * onCalculate — обработчик кнопки расчёта; onEditRoute(index) — открыть
 * ручное редактирование маршрута с индексом index.
 */
export default function RoutesCard({
    nodes = [],
    result = null,
    stale = false,
    error = null,
    onCalculate,
    onEditRoute,
}) {
    const routes = result?.routes || [];
    const unreachable = result?.unreachable || [];
    const ignoredChannels = result?.ignoredChannels || [];
    const manualCount = routes.filter((route) => route.manual).length;

    const columns = [
        { key: 'from', title: 'Откуда' },
        { key: 'to', title: 'Куда' },
        {
            key: 'path',
            title: 'Маршрут',
            render: (row) => (
                <>
                    {row.path}
                    {row.manual && (
                        <span className="es-route-manual"> · вручную</span>
                    )}
                </>
            ),
        },
        { key: 'length', title: 'Длина, м' },
    ];

    if (onEditRoute) {
        columns.push({
            key: 'actions',
            title: 'Действия',
            render: (row, index) => (
                <Button variant="ghost" onClick={() => onEditRoute(index)}>
                    Изменить
                </Button>
            ),
        });
    }

    const rows = routes.map((route) => ({
        from: nodeLabel(nodes[route.from], route.from),
        to: nodeLabel(nodes[route.to], route.to),
        path: route.nodes
            .map((nodeIndex) => nodeLabel(nodes[nodeIndex], nodeIndex))
            .join(' → '),
        length: route.length.toFixed(2),
        manual: Boolean(route.manual),
    }));

    const n = nodes.length;
    const totalPairs = result
        ? (result.ordered ? n * (n - 1) : (n * (n - 1)) / 2)
        : 0;

    return (
        <Card
            title="Маршруты"
            action={<Button onClick={onCalculate}>Рассчитать маршруты</Button>}
        >
            <Hint>
                Маршруты строятся между всеми парами узлов по кратчайшей сумме
                длин каналов (в метрах). Трафик при выборе пути не учитывается.
                Маршрут можно изменить вручную кнопкой «Изменить» — ручные
                маршруты помечаются «вручную». Результат сохраняется на сервере
                вместе со схемой кнопкой «Сохранить» и загружается при открытии
                проекта.
            </Hint>

            <Alert>{error}</Alert>

            {stale && (
                <Alert variant="info">
                    Схема изменилась — маршруты устарели. Выполните расчёт
                    заново: если сохранить схему без пересчёта, маршруты не
                    будут записаны на сервер.
                </Alert>
            )}

            {!stale && result && (
                <>
                    {ignoredChannels.length > 0 && (
                        <Alert variant="info">
                            Пропущено каналов с некорректными концами:{' '}
                            {ignoredChannels.length}.
                        </Alert>
                    )}

                    {unreachable.length > 0 && (
                        <Alert variant="info">
                            Не удалось построить маршруты для {unreachable.length}{' '}
                            пар: {formatUnreachable(unreachable, nodes)}.
                        </Alert>
                    )}

                    <Hint>
                        Построено маршрутов: {routes.length} из {totalPairs}.
                    </Hint>

                    {manualCount > 0 && (
                        <Hint>
                            Ручных маршрутов: {manualCount}. При пересчёте
                            маршрутов они будут заменены автоматическими после
                            подтверждения.
                        </Hint>
                    )}

                    {routes.length > 0 && (
                        <DataTable
                            columns={columns}
                            rows={rows}
                            rowKey={(row, i) => i}
                            showIndex={false}
                        />
                    )}
                </>
            )}

            {!stale && !result && !error && (
                <Hint>
                    Нажмите «Рассчитать маршруты», чтобы построить маршруты по
                    текущей топологии.
                </Hint>
            )}
        </Card>
    );
}
