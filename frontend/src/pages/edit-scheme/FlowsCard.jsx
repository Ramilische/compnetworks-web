import { Alert, Button, Card, DataTable, Hint } from '../../components/ui';
import { channelTypeName, validChannels } from './constants.js';

/** Имя узла для отображения (с запасным «УКn», если имя пустое). */
const nodeLabel = (node, index) => node?.name || `УК${index + 1}`;

/**
 * Карточка «Потоки в каналах»: кнопка расчёта потоков по актуальным маршрутам
 * и трафику и таблица потоков. Результат приходит из хука страницы.
 *
 * hasRoutes — есть ли актуальный результат маршрутов; routesStale — маршруты
 * были, но устарели; result — результат computeFlows (или null); stale — потоки
 * устарели после изменения схемы или маршрутов; error — текст ошибки расчёта.
 * onCalculate — обработчик кнопки расчёта.
 */
export default function FlowsCard({
    nodes = [],
    channels = [],
    channelTypes = [],
    unit = 'Мбит/с',
    hasRoutes = false,
    routesStale = false,
    result = null,
    stale = false,
    error = null,
    onCalculate,
}) {
    const flows = result?.flows || [];

    // Каналы с корректными концами и их реальные индексы в scheme.channels
    const visibleChannels = channels
        .map((channel, index) => ({ channel, index }))
        .filter(({ channel }) => validChannels([channel], nodes).length === 1);

    const columns = [
        { key: 'ends', title: 'Узлы' },
        { key: 'type', title: 'Тип канала' },
        { key: 'flow', title: `Поток, ${unit}` },
    ];

    const rows = visibleChannels.map(({ channel, index }) => ({
        ends: `${nodeLabel(nodes[channel.from], channel.from)} → ${nodeLabel(
            nodes[channel.to],
            channel.to
        )}`,
        type: channelTypeName(channelTypes, channel.typeId),
        flow: (flows[index] ?? 0).toFixed(2),
    }));

    const usedChannels = visibleChannels.filter(
        ({ index }) => (flows[index] ?? 0) > 0
    ).length;

    return (
        <Card
            title="Потоки в каналах"
            action={
                <Button onClick={onCalculate} disabled={!hasRoutes}>
                    Рассчитать потоки
                </Button>
            }
        >
            <Hint>
                Поток канала — суммарная интенсивность трафика всех пар, чьи
                маршруты проходят через канал. Единица измерения — {unit}.
                Результат сохраняется на сервере вместе со схемой кнопкой
                «Сохранить» и загружается при открытии проекта.
            </Hint>

            {!hasRoutes && !stale && (
                <Hint>
                    {routesStale
                        ? 'Маршруты устарели — пересчитайте их в карточке «Маршруты», затем рассчитайте потоки.'
                        : 'Сначала рассчитайте маршруты в карточке «Маршруты».'}
                </Hint>
            )}

            <Alert>{error}</Alert>

            {stale && (
                <Alert variant="info">
                    Схема или маршруты изменились — потоки устарели. Выполните
                    расчёт заново: если сохранить схему без пересчёта, потоки
                    не будут записаны на сервер.
                </Alert>
            )}

            {!stale && result && (
                <>
                    <Hint>
                        Каналов с ненулевым потоком: {usedChannels} из{' '}
                        {visibleChannels.length}.
                    </Hint>

                    {visibleChannels.length > 0 ? (
                        <DataTable
                            columns={columns}
                            rows={rows}
                            rowKey={(row, i) => i}
                        />
                    ) : (
                        <Hint>В схеме нет каналов с корректными концами.</Hint>
                    )}
                </>
            )}

            {!stale && !result && !error && hasRoutes && (
                <Hint>
                    Нажмите «Рассчитать потоки», чтобы рассчитать нагрузку на
                    каналы по текущим маршрутам и трафику.
                </Hint>
            )}
        </Card>
    );
}
