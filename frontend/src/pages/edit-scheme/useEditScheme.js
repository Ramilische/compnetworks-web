import { useCallback, useEffect, useState } from 'react';
import { fetchScheme, updateScheme } from './api.js';
import { deleteNodeAt, updateNodeAt, addChannel, removeChannel, computeTree, addNode, nextNodeName, defaultNodeTypeId, updateChannelAt } from './constants.js';
import {
    DEFAULT_DELAY_MODEL,
    autoAssignChannelTypes,
    buildChannelGraph,
    buildRouteFromChannels,
    computeAverageDelay,
    computeCapacityReport,
    computeCost,
    computeDelays,
    computeFlows,
    computeRoutes,
    isValidFlowResult,
    isValidRouteResult,
    replaceRouteInResult,
} from './calculations.js';

/**
 * Состояние страницы «Редактирование схемы».
 *
 * Загрузка: схема приходит с сервера по имени из параметров маршрута
 * (при смене schemeName — автоматическая перезагрузка).
 *
 * Редактирование: выбор узла на карте + контекстное меню с действиями
 * (изменить тип / имя / координаты, удалить). Изменения применяются
 * только в памяти — флаг dirty показывает, что схема не сохранена
 * на сервер.
 *
 * Расчёты: calculateRoutes строит маршруты по текущей схеме, calculateFlows —
 * потоки в каналах по актуальным маршрутам и трафику, assignBandwidths —
 * автоматически подбирает типы каналов по потокам. Задержки в каналах и узлах
 * вычисляются на лету из актуальных маршрутов, потоков, типов и выбранной
 * модели СМО; там же производно считаются средняя задержка по сети и
 * стоимость. В схеме расчёты задержек, средней задержки и стоимости не
 * сохраняются. Результаты маршрутов и потоков
 * привязаны к объекту схемы (потоки — ещё и к объекту маршрутов) и становятся
 * устаревшими при изменениях; смена типов каналов и типа/имени узла их не
 * сбрасывает. Актуальные результаты сохраняются в полях routeResult/flowResult
 * кнопкой «Сохранить» и загружаются при открытии схемы.
 *
 * Маршруты можно редактировать вручную: изменяется путь выбранной пары,
 * маршрут помечается manual, а потоки после этого требуют пересчёта.
 */
export default function useEditScheme(schemeName) {
    const [scheme, setScheme] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // Выделение узла и открытое действие контекстного меню
    const [selectedIndex, setSelectedIndex] = useState(null);
    const [menuAction, setMenuAction] = useState(null);
    const [draft, setDraft] = useState(null);
    const [draftError, setDraftError] = useState(null);
    const [dirty, setDirty] = useState(false);

    // Выделение канала и открытое действие контекстного меню
    const [selectedChannelIndex, setSelectedChannelIndex] = useState(null);
    const [channelMenuAction, setChannelMenuAction] = useState(null);
    const [channelDraft, setChannelDraft] = useState(null);
    const [channelDraftError, setChannelDraftError] = useState(null);

    // Активный инструмент панели редактирования: 'select' | 'make-channel' | 'generate-tree'
    const [activeTool, setActiveTool] = useState('select');

    // Узел-начало для создания канала (инструмент «Создать канал»)
    const [channelStartIndex, setChannelStartIndex] = useState(null);

    // Сохранение на сервер (POST /update-scheme)
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState(null);
    const [saved, setSaved] = useState(false);

    // Результат расчёта маршрутов: { schemeRef, result, error } или null.
    // schemeRef — объект схемы, для которого выполнялся расчёт: любое
    // редактирование создаёт новый объект схемы, поэтому расчёт устаревает
    // сам собой, без правки всех обработчиков изменений.
    const [routesState, setRoutesState] = useState(null);

    // Результат расчёта потоков: { schemeRef, routesRef, result, error } или null.
    // routesRef — объект routeResult, для которого считались потоки: при
    // пересчёте маршрутов создаётся новый объект, и потоки устаревают.
    const [flowState, setFlowState] = useState(null);

    // Уведомление об автоматическом назначении пропускных способностей:
    // { schemeRef, flowsRef, variant: 'success' | 'error', message } или null.
    // Привязано к текущим схеме и потокам, чтобы скрываться при их изменении.
    const [bandwidthNotice, setBandwidthNotice] = useState(null);

    // Выбранная модель задержек (M/M/1 или M/D/1) — настройка страницы,
    // в схему не сохраняется.
    const [delayModel, setDelayModel] = useState(DEFAULT_DELAY_MODEL);

    // Ручное редактирование маршрута: { routeIndex, nodes, channels, error } или null
    const [routeEditor, setRouteEditor] = useState(null);

    // Подтверждение пересчёта при наличии ручных маршрутов
    const [routeRecalcConfirm, setRouteRecalcConfirm] = useState(false);

    // Закрыть меню, снять выделение и очистить черновик
    const closeMenu = useCallback(() => {
        setSelectedIndex(null);
        setMenuAction(null);
        setDraft(null);
        setDraftError(null);
        setChannelStartIndex(null);
        setSelectedChannelIndex(null);
        setChannelMenuAction(null);
        setChannelDraft(null);
        setChannelDraftError(null);
    }, []);

    // Загрузка схемы: setState вызываются только в callback'ах promise'а,
    // не синхронно в эффекте (правило react-hooks/set-state-in-effect).
    // Заодно сбрасывает выделение и флаг dirty — используется при перезагрузке.
    const applyScheme = useCallback(
        () =>
            fetchScheme(schemeName)
                .then((content) => {
                    setScheme(content || null);

                    // Сохранённые маршруты показываем сразу после открытия —
                    // без пересчёта, только если они согласованы с топологией.
                    const savedRoutes =
                        content && isValidRouteResult(content.routeResult, content)
                            ? content.routeResult
                            : null;

                    // Потоки загружаем только вместе с валидными маршрутами
                    // и только если они согласованы с трафиком и маршрутами.
                    const savedFlows =
                        savedRoutes &&
                        isValidFlowResult(content.flowResult, content, savedRoutes)
                            ? content.flowResult
                            : null;

                    setRoutesState(
                        savedRoutes
                            ? { schemeRef: content, result: savedRoutes, error: null }
                            : null
                    );
                    setFlowState(
                        savedFlows
                            ? {
                                  schemeRef: content,
                                  routesRef: savedRoutes,
                                  result: savedFlows,
                                  error: null,
                              }
                            : null
                    );

                    setBandwidthNotice(null);
                    setRouteEditor(null);
                    setRouteRecalcConfirm(false);
                    setError(content ? null : 'пустой ответ сервера');
                    closeMenu();
                    setDirty(false);
                    setSaved(false);
                    setSaveError(null);
                })
                .catch((err) => {
                    setScheme(null);
                    setRoutesState(null);
                    setFlowState(null);
                    setBandwidthNotice(null);
                    setRouteEditor(null);
                    setRouteRecalcConfirm(false);
                    setError(`Не удалось загрузить схему «${schemeName}»: ${err.message}`);
                })
                .finally(() => setLoading(false)),
        [schemeName, closeMenu]
    );

    useEffect(() => {
        applyScheme();
    }, [applyScheme]);

    // Перезагрузка по кнопке — обработчик события, здесь setState можно
    // вызывать синхронно
    const reload = useCallback(() => {
        setLoading(true);
        applyScheme();
    }, [applyScheme]);

    // Применить схему, изменённую без изменения топологии и трафика (типы
    // каналов, тип/имя узла). Такие правки не влияют на маршруты и потоки,
    // поэтому переносим актуальные результаты на новый объект схемы.
    const applyNonTopologyScheme = useCallback(
        (nextScheme) => {
            setScheme(nextScheme);
            setRoutesState((state) =>
                state && state.schemeRef === scheme
                    ? { ...state, schemeRef: nextScheme }
                    : state
            );
            setFlowState((state) =>
                state && state.schemeRef === scheme
                    ? { ...state, schemeRef: nextScheme }
                    : state
            );
            return nextScheme;
        },
        [scheme]
    );

    // Escape закрывает меню: setState — внутри обработчика события, не в эффекте
    useEffect(() => {
        if (selectedIndex === null && selectedChannelIndex === null) return undefined;
        const onKeyDown = (event) => {
            if (event.key === 'Escape') closeMenu();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [selectedIndex, selectedChannelIndex, closeMenu]);

    // Клик где угодно на странице вне меню и узла закрывает контекстное меню
    useEffect(() => {
        if (selectedIndex === null && selectedChannelIndex === null) return undefined;
        const onDocumentClick = (event) => {
            // Не закрываем, если клик внутри меню, по узлу или по каналу
            if (event.target.closest('.es-menu')) return;
            if (event.target.closest('.ui-quickmenu')) return;
            if (event.target.closest('.es-map__node')) return;
            if (event.target.closest('.es-map__link')) return;
            if (event.target.closest('.ui-modal-backdrop')) return;
            closeMenu();
        };
        document.addEventListener('mousedown', onDocumentClick);
        return () => document.removeEventListener('mousedown', onDocumentClick);
    }, [selectedIndex, selectedChannelIndex, closeMenu]);

    // ---------- Редактирование узлов (только в памяти) ----------

    // Переключить канал между двумя узлами (только в памяти).
    // Если канал уже существует (в любом направлении) — удаляет его,
    // иначе — создаёт с типом первого доступного channelType.
    const toggleChannel = useCallback((from, to) => {
        if (!scheme) return;
        const channelTypes = scheme.channelTypes || [];
        const existing = (scheme.channels || []).find(
            (c) => (c.from === from && c.to === to) || (c.from === to && c.to === from)
        );
        if (existing) {
            setScheme((prev) => removeChannel(prev, from, to));
        } else if (channelTypes.length > 0) {
            setScheme((prev) => addChannel(prev, from, to, channelTypes[0].id));
        } else {
            setDraftError('В схеме нет типов каналов — создайте тип канала перед построением');
            return;
        }
        setDirty(true);
    }, [scheme]);

    // Построить оптимальное дерево (MST по Краскалу) между существующими узлами.
    // Добавляет каналы для рёбер дерева, которых ещё нет в схеме.
    const generateTree = useCallback(() => {
        if (!scheme) return;
        const nodes = scheme.nodes;
        if (nodes.length < 2) {
            setDraftError('Для дерева нужно не менее двух узлов');
            return;
        }
        const channelTypes = scheme.channelTypes || [];
        if (channelTypes.length === 0) {
            setDraftError('В схеме нет типов каналов — создайте тип канала перед построением');
            return;
        }
        const typeId = channelTypes[0].id;
        const tree = computeTree(nodes);
        let next = scheme;
        for (const { from, to } of tree) {
            const already = (next.channels || []).find(
                (c) => (c.from === from && c.to === to) || (c.from === to && c.to === from)
            );
            if (!already) {
                next = addChannel(next, from, to, typeId);
            }
        }
        setScheme(next);
        setDirty(true);
    }, [scheme]);

    // Создать новый узел в точке (x, y) клика (только в памяти).
    // Имя автогенерируется «УК1», «УК2»…, тип — первый nodeType,
    // координаты округляются до 0.01.
    const createNode = useCallback((x, y) => {
        if (!scheme) return;
        const typeId = defaultNodeTypeId(scheme.nodeTypes);
        if (typeId === null) {
            setDraftError('В схеме нет типов узлов — создайте тип узла перед добавлением');
            return;
        }
        const name = nextNodeName(scheme.nodes);
        const nx = Math.round(x * 100) / 100;
        const ny = Math.round(y * 100) / 100;
        setScheme((prev) => addNode(prev, name, nx, ny, typeId));
        setDirty(true);
    }, [scheme]);

    // Клик по узлу на карте: выделить узел и открыть меню действий.
    // В режиме «Создать канал»: первый клик помечает узел-начало,
    // второй клик (на другом узле) создаёт канал или удаляет существующий.
    // В режиме «Создать узел»: клик по существующему узлу выделяет его
    // (как в режиме «Выделить»), новый узел создаётся по клику на фоне.
    const selectNode = useCallback((index) => {
        if (activeTool === 'make-channel') {
            if (channelStartIndex === null) {
                // Первый клик — помечаем узел-начало
                setChannelStartIndex(index);
            } else if (channelStartIndex === index) {
                // Повторный клик на том же узле — отмена
                setChannelStartIndex(null);
            } else {
                // Второй клик на другом узле — переключить канал
                toggleChannel(channelStartIndex, index);
                setChannelStartIndex(null);
            }
            return;
        }
        setSelectedIndex(index);
        setMenuAction(null);
        setDraftError(null);
    }, [activeTool, channelStartIndex, toggleChannel]);

    // Открыть форму действия, предзаполнив черновик значениями узла
    const openAction = useCallback(
        (action) => {
            if (!scheme || selectedIndex === null) return;
            const node = scheme.nodes[selectedIndex];
            setDraft({ name: node.name, typeId: node.typeId, x: node.x, y: node.y });
            setMenuAction(action);
            setDraftError(null);
        },
        [scheme, selectedIndex]
    );

    // Обновить черновик (введённые значения пока не применены к схеме)
    const updateDraft = useCallback((patch) => {
        setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    }, []);

    // Вернуться из формы к списку действий
    const cancelAction = useCallback(() => {
        setMenuAction(null);
        setDraftError(null);
    }, []);

    // Применить действие: проверить черновик и изменить схему в памяти
    const applyAction = useCallback(() => {
        if (!scheme || selectedIndex === null || !menuAction || !draft) return;
        if (menuAction !== 'edit') return;

        const name = String(draft.name ?? '').trim();
        if (!name) {
            setDraftError('Имя узла не может быть пустым');
            return;
        }
        const nodeTypes = scheme.nodeTypes || [];
        if (!nodeTypes.some((t) => t.id === draft.typeId)) {
            setDraftError('Выбранный тип узла не существует');
            return;
        }
        const x = Number(draft.x);
        const y = Number(draft.y);
        if (draft.x === '' || draft.y === '' || !Number.isFinite(x) || !Number.isFinite(y)) {
            setDraftError('Координаты должны быть числами');
            return;
        }

        const current = scheme.nodes[selectedIndex];
        const nextScheme = updateNodeAt(scheme, selectedIndex, {
            name,
            typeId: draft.typeId,
            x,
            y,
        });

        // Изменение имени/типа узла не меняет топологию — маршруты и потоки
        // остаются актуальными. Смена координат меняет длины каналов.
        if (Number(current?.x) === x && Number(current?.y) === y) {
            applyNonTopologyScheme(nextScheme);
        } else {
            setScheme(nextScheme);
        }

        setDirty(true);
        setMenuAction(null);
        setDraftError(null);
    }, [scheme, selectedIndex, menuAction, draft, applyNonTopologyScheme]);

    // Фактический пересчёт маршрутов (автоматические кратчайшие пути).
    const performCalculateRoutes = useCallback(() => {
        if (!scheme) return;
        try {
            const result = computeRoutes(scheme);
            setRoutesState({ schemeRef: scheme, result, error: null });
            setDirty(true);
        } catch (err) {
            setRoutesState({ schemeRef: scheme, result: null, error: err.message });
        }
    }, [scheme]);

    // Актуальный расчёт: тот же объект схемы, для которого он выполнялся.
    // Иначе результат устарел (показывается подсказка «выполните заново»).
    // Устаревшая ошибка расчёта просто скрывается — показывать её нет смысла.
    const routesCurrent =
        routesState && routesState.schemeRef === scheme ? routesState : null;
    const routesStale = Boolean(routesState?.result && routesState.schemeRef !== scheme);

    // Кнопка «Рассчитать маршруты»: при наличии ручных маршрутов сначала
    // спрашиваем подтверждение, так как все маршруты будут заменены.
    const calculateRoutes = useCallback(() => {
        if (!scheme) return;
        if (routesCurrent?.result?.routes?.some((route) => route.manual)) {
            setRouteRecalcConfirm(true);
            return;
        }
        performCalculateRoutes();
    }, [scheme, routesCurrent, performCalculateRoutes]);

    const confirmRouteRecalc = useCallback(() => {
        setRouteRecalcConfirm(false);
        performCalculateRoutes();
    }, [performCalculateRoutes]);

    const cancelRouteRecalc = useCallback(() => setRouteRecalcConfirm(false), []);

    // Рассчитать потоки в каналах по актуальным маршрутам и матрице трафика.
    // Успешный расчёт, как и маршруты, — несохранённое изменение схемы.
    const calculateFlows = useCallback(() => {
        if (!scheme) return;
        if (!routesCurrent?.result) {
            setFlowState({
                schemeRef: scheme,
                routesRef: null,
                result: null,
                error: 'Сначала рассчитайте маршруты',
            });
            return;
        }
        try {
            const result = computeFlows(scheme, routesCurrent.result);
            setFlowState({
                schemeRef: scheme,
                routesRef: routesCurrent.result,
                result,
                error: null,
            });
            setDirty(true);
        } catch (err) {
            setFlowState({
                schemeRef: scheme,
                routesRef: routesCurrent.result,
                result: null,
                error: err.message,
            });
        }
    }, [scheme, routesCurrent]);

    // Актуальные потоки: расчёт выполнен для текущей схемы и текущих
    // маршрутов. Иначе результат устарел и скрывается.
    const flowRoutesRef = routesCurrent?.result ?? null;
    const flowsCurrent =
        flowState &&
        flowState.schemeRef === scheme &&
        flowState.routesRef === flowRoutesRef
            ? flowState
            : null;
    const flowsStale = Boolean(flowState?.result && !flowsCurrent);

    // ---------- Ручное редактирование маршрутов ----------

    const manualRouteCount =
        routesCurrent?.result?.routes?.filter((route) => route.manual).length ?? 0;

    const editedRoute =
        routeEditor && routesCurrent?.result?.routes?.[routeEditor.routeIndex]
            ? routesCurrent.result.routes[routeEditor.routeIndex]
            : null;

    // Доступные следующие каналы из последнего узла редактируемого пути
    let routeEditorOptions = [];
    if (routeEditor && editedRoute) {
        const lastNode = routeEditor.nodes[routeEditor.nodes.length - 1];
        if (lastNode !== editedRoute.to) {
            const graph = buildChannelGraph(scheme, {
                directed: routesCurrent.result.directed,
            });
            routeEditorOptions = (graph.adjacency[lastNode] || []).filter(
                (edge) => !routeEditor.nodes.includes(edge.to)
            );
        }
    }

    const openRouteEditor = useCallback(
        (routeIndex) => {
            if (!routesCurrent?.result) return;
            const route = routesCurrent.result.routes[routeIndex];
            if (!route) return;
            closeMenu();
            setRouteEditor({
                routeIndex,
                nodes: [...route.nodes],
                channels: [...route.channels],
                error: null,
            });
        },
        [routesCurrent, closeMenu]
    );

    const closeRouteEditor = useCallback(() => setRouteEditor(null), []);

    const truncateRouteEditor = useCallback((position) => {
        setRouteEditor((prev) => {
            if (!prev) return prev;
            if (
                !Number.isInteger(position) ||
                position < 0 ||
                position >= prev.nodes.length - 1
            ) {
                return prev;
            }
            return {
                ...prev,
                nodes: prev.nodes.slice(0, position + 1),
                channels: prev.channels.slice(0, position),
                error: null,
            };
        });
    }, []);

    const undoRouteStep = useCallback(() => {
        setRouteEditor((prev) => {
            if (!prev || prev.nodes.length <= 1) return prev;
            return {
                ...prev,
                nodes: prev.nodes.slice(0, -1),
                channels: prev.channels.slice(0, -1),
                error: null,
            };
        });
    }, []);

    const resetRouteEditor = useCallback(() => {
        setRouteEditor((prev) => {
            if (!prev) return prev;
            const route = routesCurrent?.result?.routes?.[prev.routeIndex];
            if (!route) return prev;
            return { ...prev, nodes: [route.from], channels: [], error: null };
        });
    }, [routesCurrent]);

    const appendRouteChannel = useCallback(
        (channelIndex) => {
            if (!scheme || !routeEditor || !routesCurrent?.result) return;
            const currentRoute =
                routesCurrent.result.routes[routeEditor.routeIndex];
            if (!currentRoute) return;

            const nodes = routeEditor.nodes;
            const lastNode = nodes[nodes.length - 1];
            if (lastNode === currentRoute.to) {
                setRouteEditor((prev) =>
                    prev ? { ...prev, error: 'Целевой узел уже достигнут' } : prev
                );
                return;
            }

            const graph = buildChannelGraph(scheme, {
                directed: routesCurrent.result.directed,
            });
            const edge = (graph.adjacency[lastNode] || []).find(
                (item) =>
                    item.channelIndex === channelIndex &&
                    !nodes.includes(item.to)
            );
            if (!edge) {
                setRouteEditor((prev) =>
                    prev ? { ...prev, error: 'Этот переход недоступен' } : prev
                );
                return;
            }

            setRouteEditor((prev) =>
                prev
                    ? {
                          ...prev,
                          nodes: [...prev.nodes, edge.to],
                          channels: [...prev.channels, channelIndex],
                          error: null,
                      }
                    : prev
            );
        },
        [scheme, routeEditor, routesCurrent]
    );

    const applyRouteEdit = useCallback(() => {
        if (!scheme || !routeEditor || !routesCurrent?.result) return;
        const currentResult = routesCurrent.result;
        const originalRoute = currentResult.routes[routeEditor.routeIndex];
        if (!originalRoute) {
            setRouteEditor((prev) =>
                prev ? { ...prev, error: 'Маршрут не найден' } : prev
            );
            return;
        }

        const lastNode = routeEditor.nodes[routeEditor.nodes.length - 1];
        if (lastNode !== originalRoute.to) {
            setRouteEditor((prev) =>
                prev
                    ? {
                          ...prev,
                          error: 'Маршрут должен заканчиваться в целевом узле',
                      }
                    : prev
            );
            return;
        }

        const samePath =
            routeEditor.nodes.length === originalRoute.nodes.length &&
            routeEditor.nodes.every(
                (node, index) => node === originalRoute.nodes[index]
            ) &&
            routeEditor.channels.length === originalRoute.channels.length &&
            routeEditor.channels.every(
                (channelIndex, index) =>
                    channelIndex === originalRoute.channels[index]
            );

        if (samePath) {
            setRouteEditor(null);
            return;
        }

        try {
            const route = buildRouteFromChannels(
                scheme,
                originalRoute.from,
                originalRoute.to,
                routeEditor.channels,
                { directed: currentResult.directed }
            );
            const nextResult = replaceRouteInResult(
                currentResult,
                routeEditor.routeIndex,
                route
            );
            if (!isValidRouteResult(nextResult, scheme)) {
                throw new Error('Полученный маршрут не согласован со схемой');
            }
            setRoutesState({ ...routesCurrent, result: nextResult, error: null });
            setDirty(true);
            setRouteEditor(null);
        } catch (err) {
            setRouteEditor((prev) =>
                prev ? { ...prev, error: err.message } : prev
            );
        }
    }, [scheme, routeEditor, routesCurrent]);

    // Отчёт о пропускной способности строится по актуальным потокам и
    // текущим типам каналов; отдельно в схеме он не хранится.
    let capacityReport = null;
    let capacityError = null;
    if (flowsCurrent?.result) {
        try {
            capacityReport = computeCapacityReport(scheme, flowsCurrent.result);
        } catch (err) {
            capacityError = err.message;
        }
    }

    // Задержки в каналах и узлах выводятся из актуальных маршрутов, потоков,
    // типов и выбранной модели; отдельного результата в схеме нет.
    let delayReport = null;
    let delayError = null;
    if (flowsCurrent?.result && routesCurrent?.result) {
        try {
            delayReport = computeDelays(
                scheme,
                routesCurrent.result,
                flowsCurrent.result,
                { model: delayModel }
            );
        } catch (err) {
            delayError = err.message;
        }
    }

    // Средняя задержка по сети — производная от текущих задержек и маршрутов;
    // при нулевом суммарном трафике значения задержек будут null.
    let averageDelay = null;
    let averageDelayError = null;
    if (delayReport && routesCurrent?.result) {
        try {
            averageDelay = computeAverageDelay(
                scheme,
                routesCurrent.result,
                delayReport
            );
        } catch (err) {
            averageDelayError = err.message;
        }
    }

    // Стоимость сети зависит только от схемы и считается всегда, когда она
    // загружена; от маршрутов и потоков стоимость не зависит.
    let cost = null;
    let costError = null;
    if (scheme) {
        try {
            cost = computeCost(scheme);
        } catch (err) {
            costError = err.message;
        }
    }

    const capacityNotice =
        bandwidthNotice &&
        bandwidthNotice.schemeRef === scheme &&
        bandwidthNotice.flowsRef === (flowsCurrent?.result ?? null)
            ? bandwidthNotice
            : null;

    // Автоматически назначить пропускные способности по актуальным потокам.
    // Меняются только channels[].typeId; маршруты и потоки сохраняются.
    const assignBandwidths = useCallback(() => {
        if (!scheme) return;
        if (!flowsCurrent?.result) {
            setBandwidthNotice({
                schemeRef: scheme,
                flowsRef: null,
                variant: 'error',
                message: 'Сначала рассчитайте потоки',
            });
            return;
        }
        try {
            const assignment = autoAssignChannelTypes(scheme, flowsCurrent.result);
            if (assignment.changedCount === 0) {
                setBandwidthNotice({
                    schemeRef: scheme,
                    flowsRef: flowsCurrent.result,
                    variant: 'success',
                    message: 'У всех каналов уже подходящие типы — изменений не требуется',
                });
                return;
            }
            const nextScheme = applyNonTopologyScheme({
                ...scheme,
                channels: assignment.channels,
            });
            setDirty(true);
            setBandwidthNotice({
                schemeRef: nextScheme,
                flowsRef: flowsCurrent.result,
                variant: 'success',
                message: 'Пропускные способности назначены автоматически',
            });
        } catch (err) {
            setBandwidthNotice({
                schemeRef: scheme,
                flowsRef: flowsCurrent.result,
                variant: 'error',
                message: err.message,
            });
        }
    }, [scheme, flowsCurrent, applyNonTopologyScheme]);

    // Установить значение ячейки traffic.matrix[i][j] (и симметрично matrix[j][i]).
    const setTrafficValue = useCallback((i, j, value) => {
        if (!scheme) return;
        const num = Number(value);
        if (!Number.isFinite(num) || num < 0) {
            setDraftError('Значение трафика должно быть числом ≥ 0');
            return;
        }
        const matrix = (scheme.traffic?.matrix || []).map((row) => [...row]);
        matrix[i][j] = num;
        matrix[j][i] = num;
        setScheme((prev) => ({
            ...prev,
            traffic: { ...prev.traffic, matrix },
        }));
        setDirty(true);
        setDraftError(null);
    }, [scheme]);

    // Удалить выбранный узел (с поправкой на каналы и traffic.matrix)
    const confirmDelete = useCallback(() => {
        if (!scheme || selectedIndex === null) return;
        setScheme((prev) => deleteNodeAt(prev, selectedIndex));
        setDirty(true);
        closeMenu();
    }, [scheme, selectedIndex, closeMenu]);

    // ---------- Редактирование каналов (только в памяти) ----------

    // Выделить канал на карте и открыть меню действий
    const selectChannel = useCallback((index) => {
        setSelectedChannelIndex(index);
        setChannelMenuAction(null);
        setChannelDraftError(null);
    }, []);

    // Открыть форму действия канала, предзаполнив черновик
    const openChannelAction = useCallback(
        (action) => {
            if (!scheme || selectedChannelIndex === null) return;
            const channel = scheme.channels[selectedChannelIndex];
            if (action === 'edit' || action === 'type') {
                setChannelDraft({ typeId: channel.typeId });
            }
            setChannelMenuAction(action);
            setChannelDraftError(null);
        },
        [scheme, selectedChannelIndex]
    );

    // Обновить черновик канала
    const updateChannelDraft = useCallback((patch) => {
        setChannelDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    }, []);

    // Вернуться из формы к списку действий канала
    const cancelChannelAction = useCallback(() => {
        setChannelMenuAction(null);
        setChannelDraftError(null);
    }, []);

    // Применить действие канала: изменить тип
    const applyChannelAction = useCallback(() => {
        if (!scheme || selectedChannelIndex === null || !channelMenuAction || !channelDraft) return;
        if (channelMenuAction !== 'edit') return;

        const channelTypes = scheme.channelTypes || [];
        if (!channelTypes.some((t) => t.id === channelDraft.typeId)) {
            setChannelDraftError('Выбранный тип канала не существует');
            return;
        }

        // Смена типа канала не влияет на маршруты и потоки — сохраняем их
        applyNonTopologyScheme(
            updateChannelAt(scheme, selectedChannelIndex, { typeId: channelDraft.typeId })
        );

        setDirty(true);
        setChannelMenuAction(null);
        setChannelDraftError(null);
    }, [scheme, selectedChannelIndex, channelMenuAction, channelDraft, applyNonTopologyScheme]);

    // Удалить выбранный канал
    const confirmDeleteChannel = useCallback(() => {
        if (!scheme || selectedChannelIndex === null) return;
        setScheme((prev) => {
            const channels = (prev.channels || []).filter((_, i) => i !== selectedChannelIndex);
            return { ...prev, channels };
        });
        setDirty(true);
        closeMenu();
    }, [scheme, selectedChannelIndex, closeMenu]);

    // Сохранить схему на сервер (POST /update-scheme перезаписывает nodes.json).
    // В payload попадают только актуальные расчёты: сохранённые в схеме
    // устаревшие routeResult/flowResult отбрасываются, текущие добавляются.
    const saveScheme = useCallback(() => {
        if (!scheme || saving) return;
        const payload = { ...scheme };
        delete payload.routeResult;
        delete payload.flowResult;
        if (routesCurrent?.result) {
            payload.routeResult = routesCurrent.result;
        }
        if (flowsCurrent?.result) {
            payload.flowResult = flowsCurrent.result;
        }
        // В загруженной схеме schemeName есть, но подстрахуемся именем из маршрута
        if (!payload.schemeName) {
            payload.schemeName = schemeName;
        }
        setSaving(true);
        setSaveError(null);
        updateScheme(payload)
            .then(() => {
                setSaved(true);
                setDirty(false);
            })
            .catch((err) => {
                setSaved(false);
                setSaveError(`Не удалось сохранить схему: ${err.message}`);
            })
            .finally(() => setSaving(false));
    }, [scheme, schemeName, saving, routesCurrent, flowsCurrent]);

    return {
        scheme,
        loading,
        error,
        reload,
        dirty,
        saving,
        saveError,
        saved,
        saveScheme,
        selectedIndex,
        menuAction,
        draft,
        draftError,
        activeTool,
        setActiveTool,
        channelStartIndex,
        selectNode,
        closeMenu,
        openAction,
        updateDraft,
        applyAction,
        cancelAction,
        confirmDelete,
        generateTree,
        createNode,
        selectedChannelIndex,
        channelMenuAction,
        channelDraft,
        channelDraftError,
        selectChannel,
        openChannelAction,
        updateChannelDraft,
        cancelChannelAction,
        applyChannelAction,
        confirmDeleteChannel,
        setTrafficValue,
        routesResult: routesCurrent?.result ?? null,
        routesError: routesCurrent?.error ?? null,
        routesStale,
        calculateRoutes,
        routeEditor,
        editedRoute,
        routeEditorOptions,
        manualRouteCount,
        routeRecalcConfirm,
        openRouteEditor,
        closeRouteEditor,
        truncateRouteEditor,
        undoRouteStep,
        resetRouteEditor,
        appendRouteChannel,
        applyRouteEdit,
        confirmRouteRecalc,
        cancelRouteRecalc,
        flowResult: flowsCurrent?.result ?? null,
        flowError: flowsCurrent?.error ?? null,
        flowStale: flowsStale,
        calculateFlows,
        capacityReport,
        capacityError,
        capacityNotice,
        assignBandwidths,
        delayModel,
        setDelayModel,
        delayReport,
        delayError,
        averageDelay,
        averageDelayError,
        cost,
        costError,
    };
}
