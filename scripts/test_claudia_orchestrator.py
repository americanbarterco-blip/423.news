import unittest
import subprocess
import os
import sys
import time
from unittest.mock import patch
from scripts.claudia_orchestrator import Task, dispatch, task_plan, run_command


class OrchestratorTests(unittest.TestCase):
    def test_plan_has_dependencies_and_parallel_discovery(self):
        tasks = {task.task_id: task for task in task_plan(True)}
        self.assertEqual(tasks["queue_discoveries"].depends_on,
                         ("public_discovery", "community_discovery"))
        self.assertEqual(tasks["draft_and_publish"].depends_on,
                         ("process_submissions", "research_batch", "transcribe_discovered_media"))
        self.assertTrue(tasks["transcribe_discovered_media"].failure_is_nonfatal)
        for task_id in ("public_discovery","community_discovery","queue_discoveries","process_submissions","research_batch"):
            self.assertTrue(tasks[task_id].failure_is_nonfatal,task_id)
        self.assertFalse(tasks["draft_and_publish"].failure_is_nonfatal)
        self.assertEqual(tasks["public_discovery"].depends_on, ())

    def test_supabase_tasks_are_omitted_without_credentials(self):
        tasks = task_plan(False)
        ids = {task.task_id for task in tasks}
        self.assertEqual(ids, {"public_discovery", "community_discovery", "transcribe_discovered_media"})
        calls = []
        def runner(command, **kwargs):
            calls.append(command[1])
            class Result:
                returncode = 0
                stdout = "ok"
                stderr = ""
            return Result()
        result = dispatch(tasks, runner=runner, max_parallel=2)
        self.assertTrue(all(task.status == "completed" for task in result))
        self.assertEqual(len(calls), 3)

    def test_independent_tasks_run_and_dependants_wait(self):
        calls = []
        def runner(command, **kwargs):
            calls.append(command[-1])
            class Result:
                returncode = 0
                stdout = "ok"
                stderr = ""
            return Result()
        tasks = [Task("a", ["a"], priority=20), Task("b", ["b"], priority=10),
                 Task("c", ["c"], depends_on=("a", "b"))]
        result = dispatch(tasks, runner=runner, max_parallel=2)
        self.assertEqual({task.status for task in result}, {"completed"})
        self.assertEqual(set(calls), {"a", "b", "c"})

    def test_failed_dependency_escalates_downstream(self):
        def runner(command, **kwargs):
            class Result:
                returncode = 1
                stdout = ""
                stderr = "failure"
            return Result()
        tasks = [Task("a", ["a"], max_attempts=1), Task("b", ["b"], depends_on=("a",))]
        result = dispatch(tasks, runner=runner, max_parallel=1)
        self.assertEqual(result[0].status, "failed")
        self.assertEqual(result[1].status, "escalated")
        self.assertIn("dependency", result[1].last_error)

    def test_nonfatal_task_failure_does_not_block_dependants(self):
        def runner(command, **kwargs):
            class Result:
                returncode = 1 if command[0] == "optional" else 0
                stdout = ""
                stderr = "optional transcription unavailable" if command[0] == "optional" else ""
            return Result()
        tasks = [Task("optional", ["optional"], max_attempts=1, failure_is_nonfatal=True),
                 Task("publish", ["publish"], depends_on=("optional",))]
        result = dispatch(tasks, runner=runner, max_parallel=1)
        self.assertEqual(result[0].status, "completed_with_warning")
        self.assertIn("optional transcription unavailable", result[0].last_error)
        self.assertEqual(result[1].status, "completed")



    @unittest.skipUnless(os.name == "posix","process-group timeout test requires POSIX")
    def test_run_command_kills_child_processes_on_timeout(self):
        script=("import subprocess,sys,time; "
                "subprocess.Popen([sys.executable,'-c','import time; time.sleep(30)']); "
                "time.sleep(30)")
        started=time.monotonic()
        with self.assertRaises(subprocess.TimeoutExpired):
            run_command([sys.executable,"-c",script],timeout=0.5)
        self.assertLess(time.monotonic()-started,5)

    def test_tasks_have_bounded_execution_timeouts(self):
        captured={}
        def runner(command, **kwargs):
            captured["timeout"]=kwargs["timeout"]
            class Result:
                returncode=0
                stdout="ok"
                stderr=""
            return Result()
        task=Task("bounded",["bounded"],timeout_seconds=42)
        result=dispatch([task],runner=runner,max_parallel=1)
        self.assertEqual(result[0].status,"completed")
        self.assertEqual(captured["timeout"],42)

    def test_timed_out_task_is_recorded_for_next_scheduled_retry(self):
        def runner(command, **kwargs):
            raise subprocess.TimeoutExpired(command,kwargs["timeout"])
        task=Task("slow",["slow"],max_attempts=1,timeout_seconds=30)
        result=dispatch([task],runner=runner,max_parallel=1)
        self.assertEqual(result[0].status,"failed")
        self.assertIn("30-second timeout",result[0].last_error)
        self.assertEqual(result[0].attempts,1)



    def test_failed_dependency_cascades_when_dependents_are_listed_first(self):
        calls=[]
        def runner(command, **kwargs):
            calls.append(command[0])
            class Result:
                stdout=""
                stderr=""
                def __init__(self,code): self.returncode=code
            return Result(1 if command[0]=="discovery" else 0)
        tasks=[
            Task("research",["research"],depends_on=("queue",)),
            Task("queue",["queue"],depends_on=("discovery",)),
            Task("discovery",["discovery"],max_attempts=1),
        ]
        result=dispatch(tasks,runner=runner,max_parallel=1)
        statuses={task.task_id:task.status for task in result}
        self.assertEqual(statuses,{"research":"escalated","queue":"escalated","discovery":"failed"})
        self.assertEqual(calls,["discovery"])

    def test_dependency_cycle_is_recorded_as_escalation(self):
        def runner(command, **kwargs):
            raise AssertionError("cyclic tasks must never be launched")
        tasks=[Task("a",["a"],depends_on=("b",)),Task("b",["b"],depends_on=("a",))]
        result=dispatch(tasks,runner=runner,max_parallel=1)
        self.assertEqual({task.status for task in result},{"escalated"})
        self.assertIn("Unresolved dependency state",result[0].last_error)

    def test_retries_before_failure(self):
        calls = []
        def runner(command, **kwargs):
            calls.append(1)
            class Result:
                returncode = 0 if len(calls) == 2 else 1
                stdout = ""
                stderr = ""
            return Result()
        task = Task("retry", ["retry"], max_attempts=2)
        with patch("scripts.claudia_orchestrator.time.sleep"):
            result = dispatch([task], runner=runner, max_parallel=1)
        self.assertEqual(result[0].status, "completed")
        self.assertEqual(result[0].attempts, 2)


if __name__ == "__main__":
    unittest.main()
