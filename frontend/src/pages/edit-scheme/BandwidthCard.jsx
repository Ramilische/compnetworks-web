import { Alert, Button, Card, DataTable, Hint } from '../../components/ui';
import { channelTypeName } from './constants.js';

/** Имя узла для отображения (с запасным «УКn», если имя пустое). */
const nodeLabel = (node, index) => node?.name || `УК${index + 1}`;

/**
 * Карточка «Пропускные способности»: сравнение потоков с пропускной
 * способностью текущих типов каналов и кнопка автоматического назначения.
 *
 * report — результат computeCapacityReport (или null); reportError — ошибка
 * построения отчёта; hasFlows — есть ли актуальные потоки; flowsStale — потоки
 * устарели; notice — сообщение об автоматическом назначении
 * ({ variant, message }) или null; onAssign — обработчик кнопки назначения.
 */
export default function BandwidthCard({
    nodes = [],
    channels = [],
    channelTypes = [],
    report = null,
    reportError = null,
    hasFlows = false,
    flowsStale = false,
    notice = null,
    onAssign,
}) {
    const rows = (report || []).map((entry) => {
        const channel = channels[entry.channelIndex] || {};
        const typeName = channelTypeName(channelTypes, channel.typeId);
        let status = 'Достаточно';
        let ok = true;

        if (!entry.typeFound) {
            status = 'Тип не найден';
            ok = false;
        } else if (!entry.sufficient) {
            status = 'Недостаточно';
            ok = false;
        }

        return {
            channelIndex: entry.channelIndex,
            ends: `${nodeLabel(nodes[channel.from], channel.from)} → ${nodeLabel(
                nodes[channel.to],
                channel.to
            )}`,
            type: typeName,
            flow: entry.flowMbps.toFixed(2),
            bandwidth: entry.bandwidth === null ? '—' : entry.bandwidth.toFixed(2),
            status,
            ok,
        };
    });

    const columns = [
        { key: 'ends', title: 'Узлы' },
        { key: 'type', title: 'Тип канала' },
        { key: 'flow', title: 'Поток, Мбит/с' },
        { key: 'bandwidth', title: 'Пропускная способность, Мбит/с' },
        {
            key: 'status',
            title: 'Статус',
            render: (row) => (
                <span
                    className={`es-capacity__status${
                        row.ok
                            ? ' es-capacity__status--ok'
                            : ' es-capacity__status--bad'
                    }`}
                >
                    {row.status}
                </span>
            ),
        },
    ];

    const problemCount = rows.filter((row) => !row.ok).length;

    return (
        <Card
            title="Пропускные способности"
            action={
                <Button
                    onClick={onAssign}
                    disabled={!hasFlows || Boolean(reportError)}
                >
                    Назначить пропускные способности
                </Button>
            }
        >
            <Hint>
                Сравнение выполняется в Мбит/с: потоки пересчитываются из единицы
                матрицы трафика при необходимости. Автоматически каждому каналу
                назначается самый дешёвый тип с достаточной пропускной
                способностью. Вручную тип канала меняется через контекстное меню
                канала на карте.
            </Hint>

            {!hasFlows && (
                <Hint>
                    {flowsStale
                        ? 'Потоки устарели — пересчитайте их в карточке «Потоки в каналах», затем назначьте пропускные способности.'
                        : 'Сначала рассчитайте потоки в карточке «Потоки в каналах».'}
                </Hint>
            )}

            <Alert>{reportError}</Alert>

            {notice && <Alert variant={notice.variant}>{notice.message}</Alert>}

            {report && (
                <>
                    <Hint>
                        Каналов с недостаточной пропускной способностью:{' '}
                        {problemCount} из {rows.length}.
                    </Hint>

                    {rows.length > 0 ? (
                        <DataTable
                            columns={columns}
                            rows={rows}
                            rowKey={(row) => row.channelIndex}
                        />
                    ) : (
                        <Hint>В схеме нет каналов с корректными концами.</Hint>
                    )}
                </>
            )}

            {!report && hasFlows && !reportError && (
                <Hint>
                    Нажмите «Назначить пропускные способности», чтобы подобрать
                    типы каналов по потокам.
                </Hint>
            )}
        </Card>
    );
}
