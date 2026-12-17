import { Alert, Card, Hint, Summary } from '../../components/ui';
import { DELAY_MODEL_MD1 } from './calculations.js';

/**
 * Карточка «Итоги»: средняя задержка пакета по сети и стоимость.
 *
 * averageDelay — результат computeAverageDelay (или null); averageDelayError —
 * ошибка его расчёта; cost — результат computeCost (или null); costError —
 * ошибка расчёта стоимости; hasFlows — есть ли актуальные потоки;
 * flowsStale — потоки устарели; hasDelays — есть ли актуальный расчёт задержек;
 * model — выбранная модель СМО (для подписи средней задержки).
 */
export default function ResultsCard({
    averageDelay = null,
    averageDelayError = null,
    cost = null,
    costError = null,
    hasFlows = false,
    flowsStale = false,
    hasDelays = false,
    model,
}) {
    const modelLabel = model === DELAY_MODEL_MD1 ? 'M/D/1' : 'M/M/1';
    const averageAvailable = Boolean(
        averageDelay && typeof averageDelay.averageDelayMs === 'number'
    );

    const averageItems = averageDelay
        ? averageAvailable
            ? [
                  {
                      value: averageDelay.averageDelayMs.toFixed(3),
                      label: 'средняя задержка, мс',
                  },
                  {
                      value: averageDelay.channelDelayMs.toFixed(3),
                      label: 'в каналах, мс',
                  },
                  {
                      value: averageDelay.nodeDelayMs.toFixed(3),
                      label: 'в узлах, мс',
                  },
                  {
                      value: averageDelay.totalTrafficMbps.toFixed(2),
                      label: 'суммарный трафик, Мбит/с',
                  },
              ]
            : [
                  { value: '—', label: 'средняя задержка, мс' },
                  {
                      value: averageDelay.totalTrafficMbps.toFixed(2),
                      label: 'суммарный трафик, Мбит/с',
                  },
              ]
        : [];

    const costItems = cost
        ? [
              { value: cost.totalCost.toFixed(2), label: 'итого, ₽' },
              { value: cost.nodesCost.toFixed(2), label: 'узлы, ₽' },
              { value: cost.channelsCost.toFixed(2), label: 'каналы, ₽' },
          ]
        : [];

    return (
        <Card title="Итоги" variant="result">
            <h3 className="es-results__subtitle">Средняя задержка</h3>
            <Hint>
                Модель СМО: {modelLabel}. Средневзвешенная по трафику сумма
                задержек в каналах и узлах.
            </Hint>

            {!hasFlows && (
                <Hint>
                    {flowsStale
                        ? 'Потоки устарели — пересчитайте их, затем будут пересчитаны задержки и средняя задержка.'
                        : 'Сначала рассчитайте потоки и задержки.'}
                </Hint>
            )}

            {hasFlows && !hasDelays && (
                <Hint>
                    Средняя задержка недоступна: сначала исправьте ошибки в
                    карточке «Задержки».
                </Hint>
            )}

            <Alert>{averageDelayError}</Alert>

            {averageDelay && (
                <>
                    <Summary items={averageItems} />
                    {!averageAvailable && (
                        <Hint>
                            Средняя задержка не определена: суммарный трафик
                            равен 0.
                        </Hint>
                    )}
                </>
            )}

            {hasFlows && hasDelays && !averageDelay && !averageDelayError && (
                <Hint>Средняя задержка пока не рассчитана.</Hint>
            )}

            <h3 className="es-results__subtitle">Стоимость</h3>
            <Hint>
                Стоимость узлов — цена типа узла; стоимость каналов — цена за
                метр типа канала, умноженная на длину канала в метрах.
            </Hint>

            <Alert>{costError}</Alert>

            {cost && <Summary items={costItems} />}
        </Card>
    );
}
