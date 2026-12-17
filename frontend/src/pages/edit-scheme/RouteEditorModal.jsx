import { Button, ErrorText, Hint, Modal } from '../../components/ui';
import { channelTypeName, nodeDistance } from './constants.js';

/** Имя узла для отображения (с запасным «УКn», если имя пустое). */
const nodeLabel = (node, index) => node?.name || `УК${index + 1}`;

/**
 * Модальное окно ручного редактирования маршрута: путь собирается
 * последовательным выбором каналов из последнего узла. Начальный и конечный
 * узлы задаются парой маршрута; узлы в пути не повторяются.
 *
 * route — исходный маршрут; editor — { routeIndex, nodes, channels, error };
 * options — доступные следующие каналы [{ channelIndex, to }];
 * onTruncate(position), onAppend(channelIndex), onUndo, onReset, onApply,
 * onCancel — обработчики действий.
 */
export default function RouteEditorModal({
    nodes = [],
    channels = [],
    channelTypes = [],
    route = null,
    editor = null,
    options = [],
    onTruncate,
    onAppend,
    onUndo,
    onReset,
    onApply,
    onCancel,
}) {
    if (!route || !editor) return null;

    const pathLength = editor.channels.reduce((sum, channelIndex) => {
        const channel = channels[channelIndex];
        if (!channel) return sum;
        return sum + nodeDistance(nodes[channel.from], nodes[channel.to]);
    }, 0);

    const lastNode = editor.nodes[editor.nodes.length - 1];
    const targetReached = lastNode === route.to;
    const changed =
        editor.nodes.length !== route.nodes.length ||
        editor.nodes.some((node, index) => node !== route.nodes[index]) ||
        editor.channels.length !== route.channels.length ||
        editor.channels.some(
            (channelIndex, index) => channelIndex !== route.channels[index]
        );

    const title = `Редактирование маршрута «${nodeLabel(
        nodes[route.from],
        route.from
    )} → ${nodeLabel(nodes[route.to], route.to)}»`;

    return (
        <Modal title={title} onClose={onCancel} width="640px">
            <Hint>
                Маршрут — простой путь по существующим каналам. Начальный и
                конечный узлы заданы парой; можно выбрать любой путь, не
                обязательно кратчайший.
            </Hint>

            <div className="es-route-editor__path" aria-label="Текущий путь">
                {editor.nodes.map((nodeIndex, position) => (
                    <span
                        key={`${nodeIndex}-${position}`}
                        className="es-route-editor__step"
                    >
                        {position > 0 && (
                            <span className="es-route-editor__arrow">→</span>
                        )}
                        <button
                            type="button"
                            className="es-route-editor__node"
                            onClick={() => onTruncate(position)}
                            title={
                                position < editor.nodes.length - 1
                                    ? 'Обрезать путь до этого узла'
                                    : 'Последний узел пути'
                            }
                        >
                            {nodeLabel(nodes[nodeIndex], nodeIndex)}
                        </button>
                    </span>
                ))}
            </div>

            <Hint>
                Длина пути: {pathLength.toFixed(2)} м.{' '}
                {targetReached
                    ? 'Целевой узел достигнут.'
                    : 'Выберите следующий канал пути.'}
            </Hint>

            {!targetReached && (
                <>
                    <h3 className="es-route-editor__subtitle">
                        Доступные переходы из «
                        {nodeLabel(nodes[lastNode], lastNode)}»
                    </h3>
                    {options.length > 0 ? (
                        <div className="es-route-editor__options">
                            {options.map((option) => {
                                const channel = channels[option.channelIndex];
                                const typeLabel =
                                    channel && channelTypes.length > 0
                                        ? ` · ${channelTypeName(
                                              channelTypes,
                                              channel.typeId
                                          )}`
                                        : '';
                                return (
                                    <Button
                                        key={option.channelIndex}
                                        variant="ghost"
                                        onClick={() =>
                                            onAppend(option.channelIndex)
                                        }
                                    >
                                        {nodeLabel(nodes[option.to], option.to)}
                                        {typeLabel}
                                    </Button>
                                );
                            })}
                        </div>
                    ) : (
                        <Hint>
                            Нет доступных переходов из текущего узла — вернитесь
                            назад или сбросьте маршрут.
                        </Hint>
                    )}
                </>
            )}

            {editor.error && <ErrorText>{editor.error}</ErrorText>}

            <div className="ui-modal__actions">
                <Button onClick={onApply} disabled={!targetReached || !changed}>
                    Применить
                </Button>
                <Button variant="ghost" onClick={onCancel}>
                    Отмена
                </Button>
                <Button
                    variant="ghost"
                    onClick={onUndo}
                    disabled={editor.nodes.length <= 1}
                >
                    Шаг назад
                </Button>
                <Button
                    variant="ghost"
                    onClick={onReset}
                    disabled={editor.nodes.length === 1}
                >
                    Сбросить
                </Button>
            </div>
        </Modal>
    );
}
