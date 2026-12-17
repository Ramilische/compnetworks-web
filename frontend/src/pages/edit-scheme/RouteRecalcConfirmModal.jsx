import { Button, Hint, Modal } from '../../components/ui';

/**
 * Подтверждение пересчёта всех маршрутов при наличии ручных маршрутов:
 * автоматический расчёт заменит их кратчайшими путями.
 *
 * visible — показывать ли окно; manualCount — сколько ручных маршрутов будет
 * заменено; onConfirm / onCancel — действия.
 */
export default function RouteRecalcConfirmModal({
    visible = false,
    manualCount = 0,
    onConfirm,
    onCancel,
}) {
    if (!visible) return null;

    return (
        <Modal title="Пересчитать маршруты?" onClose={onCancel}>
            <Hint>
                Будут пересчитаны все маршруты по кратчайшим путям. Ручных
                маршрутов: {manualCount} — они будут заменены автоматическими.
                Продолжить?
            </Hint>
            <div className="ui-modal__actions">
                <Button variant="danger" onClick={onConfirm}>
                    Пересчитать
                </Button>
                <Button variant="ghost" onClick={onCancel}>
                    Отмена
                </Button>
            </div>
        </Modal>
    );
}
