import importlib.util, runpy, sys
import omr
spec = importlib.util.spec_from_file_location('omr.scanner', 'tmp/omr-scanner-baseline.py')
module = importlib.util.module_from_spec(spec)
sys.modules['omr.scanner'] = module
spec.loader.exec_module(module)
runpy.run_path('backend/omr/tests/test_omr_regression.py', run_name='__main__')
