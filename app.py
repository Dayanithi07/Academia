import os
import subprocess

root = os.path.dirname(os.path.abspath(__file__))
backend_dir = os.path.join(root, "backend")

os.environ["PYTHONPATH"] = os.pathsep.join([backend_dir, root])

subprocess.run(["alembic", "upgrade", "head"], cwd=backend_dir, check=True)

subprocess.Popen(
    [
        "celery",
        "-A",
        "worker.celery_app",
        "worker",
        "--loglevel=info",
        "--concurrency=1",
        "--max-tasks-per-child=10",
    ],
    cwd=root,
)

os.chdir(backend_dir)
os.execvp("uvicorn", ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "7860"])
