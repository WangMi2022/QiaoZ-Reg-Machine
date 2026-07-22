from sqlmodel import Session

from application.tasks import (
    TASK_STATUS_CANCELLED,
    TASK_STATUS_RUNNING,
    TASK_STATUS_SUCCEEDED,
    TaskLogger,
    create_register_task,
    get_task,
    request_cancel,
)
from core.db import TaskModel, engine


def _set_task_status(task_id: str, status: str) -> None:
    with Session(engine) as session:
        task = session.get(TaskModel, task_id)
        assert task is not None
        task.status = status
        session.add(task)
        session.commit()


def test_request_cancel_running_task_marks_terminal_cancelled_immediately():
    task = create_register_task({"platform": "chatgpt", "count": 1})
    task_id = task["id"]
    _set_task_status(task_id, TASK_STATUS_RUNNING)

    cancelled = request_cancel(task_id)

    assert cancelled is not None
    assert cancelled["status"] == TASK_STATUS_CANCELLED
    assert cancelled["finished_at"]
    assert get_task(task_id)["status"] == TASK_STATUS_CANCELLED


def test_cancelled_task_is_not_overwritten_by_late_worker_finish():
    task = create_register_task({"platform": "chatgpt", "count": 1})
    task_id = task["id"]
    _set_task_status(task_id, TASK_STATUS_RUNNING)
    request_cancel(task_id)

    logger = TaskLogger(task_id)
    logger.finish(TASK_STATUS_SUCCEEDED)

    assert get_task(task_id)["status"] == TASK_STATUS_CANCELLED


def test_task_logger_treats_cancelled_as_cancel_requested():
    task = create_register_task({"platform": "chatgpt", "count": 1})
    task_id = task["id"]
    _set_task_status(task_id, TASK_STATUS_RUNNING)
    request_cancel(task_id)

    assert TaskLogger(task_id).is_cancel_requested() is True
