import {
    Alert,
    Card,
    DataTable,
    Field,
    Hint,
    SelectInput,
} from '../../components/ui';
import { nodeTypeName } from './constants.js';
import {
    DELAY_MODEL_MD1,
    DELAY_MODEL_MM1,
    packetSizeToMbit,
} from './calculations.js';

/** Имя узла для отображения (с запасным «УКn», если имя пустое). */
const nodeLabel = (node, index) => node?.name || `УК${index + 1}`;

/**
 * Карточка «Задержки»: задержки пакета в каналах и узлах по текущим потокам.
 * Модель СМО (M/M/1 или M/D/1) выбирается в карточке и влияет на расчёт.
 *
 * report — результат computeDelays (или null); error — ошибка расчёта;
 * hasFlows — есть ли актуальные потоки; flowsStale — потоки устарели.
 */
export default function DelaysCard({
    nodes = [],
    channels = [],
    nodeTypes = [],
    packetSizeKb,
    model,
    onModelChange,
    report = null,
    error = null,
    hasFlows = false,
    flowsStale = false,
}) {
    const packetMbit = packetSizeToMbit(packetSizeKb);
    const packetText =
        Number.isFinite(packetMbit) && packetMbit > 0
            ? `Размер пакета: ${packetSizeKb} кБ ≈ ${packetMbit.toFixed(6)} Мбит (1 кБ = 1024 байта).`
            : 'Размер пакета не задан или некорректен.';

    const formulaText =
        model === DELAY_MODEL_MD1
            ? 'M/D/1: t = S / (2·C) + S / (2·(C − f))'
            : 'M/M/1: t = S / (C − f)';

    const channelRows = (report?.channels || []).map((row) => {
        const channel = channels[row.channelIndex] || {};
        return {
            key: row.channelIndex,
            ends: `${nodeLabel(nodes[channel.from], channel.from)} → ${nodeLabel(
                nodes[channel.to],
                channel.to
            )}`,
            flow: row.flowMbps.toFixed(2),
            bandwidth: row.bandwidth.toFixed(2),
            delay: row.delayMs.toFixed(3),
        };
    });

    const nodeRows = (report?.nodes || []).map((row) => {
        const node = nodes[row.nodeIndex] || {};
        return {
            key: row.nodeIndex,
            name: nodeLabel(nodes[row.nodeIndex], row.nodeIndex),
            type: nodeTypeName(nodeTypes, node.typeId),
            load: row.loadMbps.toFixed(2),
            speed: row.speed.toFixed(2),
            delay: row.delayMs.toFixed(3),
        };
    });

    const channelColumns = [
        { key: 'ends', title: 'Узлы' },
        { key: 'flow', title: 'Поток, Мбит/с' },
        { key: 'bandwidth', title: 'Пропускная способность, Мбит/с' },
        { key: 'delay', title: 'Задержка, мс' },
    ];

    const nodeColumns = [
        { key: 'name', title: 'Узел' },
        { key: 'type', title: 'Тип УК' },
        { key: 'load', title: 'Нагрузка, Мбит/с' },
        { key: 'speed', title: 'Пропускная способность, Мбит/с' },
        { key: 'delay', title: 'Задержка, мс' },
    ];

    return (
        <Card
            title="Задержки"
            action={
                <Field label="Модель СМО" inline>
                    <SelectInput
                        value={model}
                        onChange={(event) => onModelChange(event.target.value)}
                        options={[
                            { value: DELAY_MODEL_MM1, label: 'M/M/1' },
                            { value: DELAY_MODEL_MD1, label: 'M/D/1' },
                        ]}
                    />
                </Field>
            }
        >
            <Hint>
                {formulaText}. Для канала C — пропускная способность, f — поток;
                для узла C — пропускная способность типа УК, f — нагрузка через
                узел. {packetText} Задержки показаны в миллисекундах.
            </Hint>

            {!hasFlows && (
                <Hint>
                    {flowsStale
                        ? 'Потоки устарели — пересчитайте их в карточке «Потоки в каналах», затем задержки пересчитаются автоматически.'
                        : 'Сначала рассчитайте потоки в карточке «Потоки в каналах».'}
                </Hint>
            )}

            <Alert>{error}</Alert>

            {report && (
                <>
                    <h3 className="es-delays__subtitle">Задержки в каналах</h3>
                    {channelRows.length > 0 ? (
                        <DataTable
                            columns={channelColumns}
                            rows={channelRows}
                            rowKey={(row) => row.key}
                        />
                    ) : (
                        <Hint>В схеме нет каналов с корректными концами.</Hint>
                    )}

                    <h3 className="es-delays__subtitle">Задержки в узлах</h3>
                    {nodeRows.length > 0 ? (
                        <DataTable
                            columns={nodeColumns}
                            rows={nodeRows}
                            rowKey={(row) => row.key}
                        />
                    ) : (
                        <Hint>В схеме нет узлов.</Hint>
                    )}
                </>
            )}
        </Card>
    );
}
