import { useNavigate, useParams } from 'react-router-dom';

import { Actions, Alert, Button, Card, Hint, PageHeader } from '../components/ui';
import Toolbar from './edit-scheme/Toolbar.jsx';
import BandwidthCard from './edit-scheme/BandwidthCard.jsx';
import ChannelsCard from './edit-scheme/ChannelsCard.jsx';
import DelaysCard from './edit-scheme/DelaysCard.jsx';
import FlowsCard from './edit-scheme/FlowsCard.jsx';
import NodesCard from './edit-scheme/NodesCard.jsx';
import ResultsCard from './edit-scheme/ResultsCard.jsx';
import RouteEditorModal from './edit-scheme/RouteEditorModal.jsx';
import RouteRecalcConfirmModal from './edit-scheme/RouteRecalcConfirmModal.jsx';
import SchemeMapCard from './edit-scheme/SchemeMapCard.jsx';
import RoutesCard from './edit-scheme/RoutesCard.jsx';
import TrafficMatrixCard from './edit-scheme/TrafficMatrixCard.jsx';
import useEditScheme from './edit-scheme/useEditScheme.js';
import './styles/EditScheme.css';

/**
 * Страница «Редактирование топологии»: карта сети, таблица узлов и таблица
 * каналов. По клику (ЛКМ) на узел открывается контекстное меню: изменить
 * тип / имя / координаты, удалить узел. Изменения применяются в памяти
 * (флаг dirty); кнопка «Сохранить» отправляет схему на POST /update-scheme.
 * В карточке «Маршруты» считается кратчайший путь между всеми парами узлов,
 * в карточке «Потоки в каналах» — нагрузка на каналы по этим маршрутам,
 * в карточке «Пропускные способности» — сравнение потоков с пропускной
 * способностью типов каналов и их автоматическое назначение, в карточке
 * «Задержки» — задержки пакета в каналах и узлах по выбранной модели СМО,
 * в карточке «Итоги» — средняя задержка по сети и стоимость. В карточке
 * «Маршруты» путь выбранной пары можно отредактировать вручную.
 */
export default function EditScheme() {
    const navigate = useNavigate();
    const { schemeName } = useParams();

    const {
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
        generateTree,
        createNode,
        selectNode,
        closeMenu,
        openAction,
        updateDraft,
        applyAction,
        cancelAction,
        confirmDelete,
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
        routesResult,
        routesError,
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
        flowResult,
        flowError,
        flowStale,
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
    } = useEditScheme(schemeName);

    return (
        <div className="es">
            <PageHeader
                title={`Топология сети «${schemeName}»`}
                subtitle="Кликните по узлу на карте, чтобы изменить его или удалить"
            />

            {/* ---------- ПАНЕЛЬ ИНСТРУМЕНТОВ ---------- */}
            <Toolbar
                activeTool={activeTool}
                onToolChange={setActiveTool}
                onGenerateTree={generateTree}
            />

            {/* ---------- ОШИБКА ЗАГРУЗКИ ---------- */}
            <Alert>{error}</Alert>

            {/* ---------- ОШИБКА СОХРАНЕНИЯ ---------- */}
            <Alert>{saveError}</Alert>

            {/* ---------- ЗАГРУЗКА ---------- */}
            {loading && (
                <Card title="Проект" variant="result">
                    <Hint>Загрузка проекта…</Hint>
                </Card>
            )}

            {/* ---------- НЕСОХРАНЁННЫЕ ИЗМЕНЕНИЯ ---------- */}
            {!loading && !error && dirty && (
                <Hint>
                    Есть несохранённые изменения: «Сохранить» запишет их на сервер,
                    «Сбросить изменения» вернёт состояние, загруженное с сервера.
                </Hint>
            )}

            {/* ---------- ИЗМЕНЕНИЯ СОХРАНЕНЫ ---------- */}
            {!loading && !error && saved && !dirty && (
                <Alert variant="success">Изменения сохранены на сервере.</Alert>
            )}

            {/* ---------- СОДЕРЖИМОЕ ---------- */}
            {!loading && !error && scheme && (
                <>
                    <SchemeMapCard
                        scheme={scheme}
                        selectedIndex={selectedIndex}
                        channelStartIndex={channelStartIndex}
                        activeTool={activeTool}
                        menuAction={menuAction}
                        draft={draft}
                        draftError={draftError}
                        selectedChannelIndex={selectedChannelIndex}
                        channelMenuAction={channelMenuAction}
                        channelDraft={channelDraft}
                        channelDraftError={channelDraftError}
                        onSelectNode={selectNode}
                        onCloseMenu={closeMenu}
                        onCreateNode={createNode}
                        onSelectChannel={selectChannel}
                        onChannelAction={openChannelAction}
                        onChannelDraftChange={updateChannelDraft}
                        onChannelApply={applyChannelAction}
                        onChannelBack={cancelChannelAction}
                        onChannelDelete={confirmDeleteChannel}
                        onAction={openAction}
                        onDraftChange={updateDraft}
                        onApply={applyAction}
                        onBack={cancelAction}
                        onDelete={confirmDelete}
                    />
                    <NodesCard nodes={scheme.nodes} nodeTypes={scheme.nodeTypes} />
                    <ChannelsCard
                        channels={scheme.channels}
                        nodes={scheme.nodes}
                        channelTypes={scheme.channelTypes}
                    />
                    <TrafficMatrixCard
                        nodes={scheme.nodes}
                        traffic={scheme.traffic}
                        onCellChange={setTrafficValue}
                    />
                    <RoutesCard
                        nodes={scheme.nodes}
                        result={routesResult}
                        stale={routesStale}
                        error={routesError}
                        onCalculate={calculateRoutes}
                        onEditRoute={openRouteEditor}
                    />
                    <FlowsCard
                        nodes={scheme.nodes}
                        channels={scheme.channels}
                        channelTypes={scheme.channelTypes}
                        unit={scheme.traffic?.unit || 'Мбит/с'}
                        hasRoutes={Boolean(routesResult)}
                        routesStale={routesStale}
                        result={flowResult}
                        stale={flowStale}
                        error={flowError}
                        onCalculate={calculateFlows}
                    />
                    <BandwidthCard
                        nodes={scheme.nodes}
                        channels={scheme.channels}
                        channelTypes={scheme.channelTypes}
                        report={capacityReport}
                        reportError={capacityError}
                        hasFlows={Boolean(flowResult)}
                        flowsStale={flowStale}
                        notice={capacityNotice}
                        onAssign={assignBandwidths}
                    />
                    <DelaysCard
                        nodes={scheme.nodes}
                        channels={scheme.channels}
                        nodeTypes={scheme.nodeTypes}
                        packetSizeKb={scheme.packetSizeKb}
                        model={delayModel}
                        onModelChange={setDelayModel}
                        report={delayReport}
                        error={delayError}
                        hasFlows={Boolean(flowResult)}
                        flowsStale={flowStale}
                    />
                    <ResultsCard
                        averageDelay={averageDelay}
                        averageDelayError={averageDelayError}
                        cost={cost}
                        costError={costError}
                        hasFlows={Boolean(flowResult)}
                        flowsStale={flowStale}
                        hasDelays={Boolean(delayReport)}
                        model={delayModel}
                    />
                    <RouteEditorModal
                        nodes={scheme.nodes}
                        channels={scheme.channels}
                        channelTypes={scheme.channelTypes}
                        route={editedRoute}
                        editor={routeEditor}
                        options={routeEditorOptions}
                        onTruncate={truncateRouteEditor}
                        onAppend={appendRouteChannel}
                        onUndo={undoRouteStep}
                        onReset={resetRouteEditor}
                        onApply={applyRouteEdit}
                        onCancel={closeRouteEditor}
                    />
                    <RouteRecalcConfirmModal
                        visible={routeRecalcConfirm}
                        manualCount={manualRouteCount}
                        onConfirm={confirmRouteRecalc}
                        onCancel={cancelRouteRecalc}
                    />
                </>
            )}

            {/* ---------- ДЕЙСТВИЯ ---------- */}
            <Actions>
                {error && (
                    <Button onClick={reload}>Повторить загрузку</Button>
                )}
                {dirty && !error && (
                    <Button onClick={saveScheme} disabled={saving}>
                        {saving ? 'Сохранение…' : 'Сохранить'}
                    </Button>
                )}
                {dirty && !error && (
                    <Button variant="ghost" onClick={reload}>
                        Сбросить изменения
                    </Button>
                )}
                <Button variant="ghost" onClick={() => navigate('/choose-scheme')}>
                    К выбору проекта
                </Button>
                <Button variant="ghost" onClick={() => navigate('/')}>
                    На главную
                </Button>
            </Actions>
        </div>
    );
}
