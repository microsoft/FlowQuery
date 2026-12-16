"""Tests for the FlowQuery Runner."""

import pytest
from typing import AsyncIterator
from flowquery.compute.runner import Runner
from flowquery.graph.node import Node
from flowquery.graph.relationship import Relationship
from flowquery.graph.database import Database
from flowquery.parsing.functions.async_function import AsyncFunction
from flowquery.parsing.functions.function_metadata import FunctionDef
from flowquery.parsing.operations.load_policy import LoadPolicy, reset_load_policy, set_load_policy


# Test classes for CALL operation tests
@FunctionDef({
    "description": "Asynchronous function for testing CALL operation",
    "category": "async",
    "parameters": [],
    "output": {"description": "Yields test values", "type": "any"},
})
class _CallTestFunction(AsyncFunction):
    """Test async function for CALL operation."""
    
    def __init__(self):
        super().__init__("calltestfunction")
        self._expected_parameter_count = 0
    
    async def generate(self) -> AsyncIterator:
        yield {"result": 1, "dummy": "a"}
        yield {"result": 2, "dummy": "b"}
        yield {"result": 3, "dummy": "c"}


@FunctionDef({
    "description": "Asynchronous function for testing CALL operation with no yielded expressions",
    "category": "async",
    "parameters": [],
    "output": {"description": "Yields test values", "type": "any"},
})
class _CallTestFunctionNoObject(AsyncFunction):
    """Test async function for CALL operation without object output."""
    
    def __init__(self):
        super().__init__("calltestfunctionnoobject")
        self._expected_parameter_count = 0
    
    async def generate(self) -> AsyncIterator:
        yield 1
        yield 2
        yield 3


class TestRunner:
    """Test cases for the Runner class."""

    @pytest.mark.asyncio
    async def test_return(self):
        """Test return operation."""
        runner = Runner("return 1 + 2 as sum")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"sum": 3}

    @pytest.mark.asyncio
    async def test_return_with_multiple_expressions(self):
        """Test return with multiple expressions."""
        runner = Runner("return 1 + 2 as sum, 3 + 4 as sum2")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"sum": 3, "sum2": 7}

    @pytest.mark.asyncio
    async def test_unwind_and_return(self):
        """Test unwind and return."""
        runner = Runner("unwind [1, 2, 3] as num return num")
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"num": 1}
        assert results[1] == {"num": 2}
        assert results[2] == {"num": 3}

    @pytest.mark.asyncio
    async def test_load_and_return(self):
        """Test load and return."""
        runner = Runner(
            'load json from "https://jsonplaceholder.typicode.com/todos" as todo return todo'
        )
        await runner.run()
        results = runner.results
        assert len(results) > 0

    @pytest.mark.asyncio
    async def test_load_with_post_and_return(self):
        """Test load with post and return."""
        runner = Runner(
            'load json from "https://jsonplaceholder.typicode.com/posts" post {userId: 1} as data return data'
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1

    @pytest.mark.asyncio
    async def test_load_which_should_throw_error(self):
        """Test load which should throw error."""
        runner = Runner('load json from "http://non_existing" as data return data')
        with pytest.raises(Exception) as exc_info:
            await runner.run()
        assert "non_existing" in str(exc_info.value).lower() or "failed" in str(exc_info.value).lower()

    @pytest.mark.asyncio
    async def test_aggregated_return(self):
        """Test aggregated return."""
        runner = Runner(
            "unwind [1, 1, 2, 2] as i unwind [1, 2, 3, 4] as j return i, sum(j) as sum"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"i": 1, "sum": 20}
        assert results[1] == {"i": 2, "sum": 20}

    @pytest.mark.asyncio
    async def test_aggregated_return_with_string(self):
        """Test aggregated return with string."""
        runner = Runner(
            'unwind [1, 1, 2, 2] as i unwind ["a", "b", "c", "d"] as j return i, sum(j) as sum'
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"i": 1, "sum": "abcdabcd"}
        assert results[1] == {"i": 2, "sum": "abcdabcd"}

    @pytest.mark.asyncio
    async def test_aggregated_return_with_object(self):
        """Test aggregated return with object."""
        runner = Runner(
            "unwind [1, 1, 2, 2] as i unwind [1, 2, 3, 4] as j return i, {sum: sum(j)} as sum"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"i": 1, "sum": {"sum": 20}}
        assert results[1] == {"i": 2, "sum": {"sum": 20}}

    @pytest.mark.asyncio
    async def test_aggregated_return_with_array(self):
        """Test aggregated return with array."""
        runner = Runner(
            "unwind [1, 1, 2, 2] as i unwind [1, 2, 3, 4] as j return i, [sum(j)] as sum"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"i": 1, "sum": [20]}
        assert results[1] == {"i": 2, "sum": [20]}

    @pytest.mark.asyncio
    async def test_aggregated_return_with_multiple_aggregates(self):
        """Test aggregated return with multiple aggregates."""
        runner = Runner(
            "unwind [1, 1, 2, 2] as i unwind [1, 2, 3, 4] as j return i, sum(j) as sum, avg(j) as avg"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"i": 1, "sum": 20, "avg": 2.5}
        assert results[1] == {"i": 2, "sum": 20, "avg": 2.5}

    @pytest.mark.asyncio
    async def test_count(self):
        """Test count aggregate function."""
        runner = Runner(
            "unwind [1, 1, 2, 2] as i unwind [1, 2, 3, 4] as j return i, count(j) as cnt"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"i": 1, "cnt": 8}
        assert results[1] == {"i": 2, "cnt": 8}

    @pytest.mark.asyncio
    async def test_count_distinct(self):
        """Test count with distinct modifier."""
        runner = Runner(
            """
            unwind [1, 1, 2, 2] as i
            unwind [1, 2, 1, 2] as j
            return i, count(distinct j) as cnt
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"i": 1, "cnt": 2}
        assert results[1] == {"i": 2, "cnt": 2}

    @pytest.mark.asyncio
    async def test_count_with_strings(self):
        """Test count with string values."""
        runner = Runner(
            """
            unwind ["a", "b", "a", "c"] as s
            return count(s) as cnt
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"cnt": 4}

    @pytest.mark.asyncio
    async def test_count_distinct_with_strings(self):
        """Test count distinct with string values."""
        runner = Runner(
            """
            unwind ["a", "b", "a", "c"] as s
            return count(distinct s) as cnt
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"cnt": 3}

    @pytest.mark.asyncio
    async def test_count_ignores_null_values(self):
        """Test count skips null values."""
        runner = Runner(
            """
            unwind [1, null, 2, null, 3] as x
            return count(x) as cnt
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"cnt": 3}

    @pytest.mark.asyncio
    async def test_count_distinct_ignores_null_values(self):
        """Test count distinct skips null values."""
        runner = Runner(
            """
            unwind [1, null, 1, null, 2] as x
            return count(distinct x) as cnt
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"cnt": 2}

    @pytest.mark.asyncio
    async def test_count_over_optional_match_skips_null_nodes(self):
        """Test count over an optional match does not count null nodes."""
        await Runner(
            """
            CREATE VIRTUAL (:CountUser) AS {
                unwind [
                    {id: 1, name: 'Alice'},
                    {id: 2, name: 'Bob'},
                    {id: 3, name: 'Carol'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:CountUser)-[:REPORTS_TO]-(:CountUser) AS {
                unwind [
                    {left_id: 2, right_id: 1},
                    {left_id: 3, right_id: 1}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        # Alice has two direct reports (Bob, Carol); Bob and Carol have none.
        match = Runner(
            """
            MATCH (person:CountUser)
            OPTIONAL MATCH (report:CountUser)-[:REPORTS_TO]->(person)
            WITH person, count(DISTINCT report) AS directReportCount
            RETURN person.name AS name, directReportCount
            ORDER BY name
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 3
        assert results == [
            {"name": "Alice", "directReportCount": 2},
            {"name": "Bob", "directReportCount": 0},
            {"name": "Carol", "directReportCount": 0},
        ]

    @pytest.mark.asyncio
    async def test_avg_with_null(self):
        """Test avg with null."""
        runner = Runner("return avg(null) as avg")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"avg": None}

    @pytest.mark.asyncio
    async def test_sum_with_null(self):
        """Test sum with null."""
        runner = Runner("return sum(null) as sum")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"sum": None}

    @pytest.mark.asyncio
    async def test_avg_with_one_value(self):
        """Test avg with one value."""
        runner = Runner("return avg(1) as avg")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"avg": 1}

    @pytest.mark.asyncio
    async def test_min(self):
        """Test min aggregate function."""
        runner = Runner("unwind [3, 1, 4, 1, 5, 9] as n return min(n) as minimum")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"minimum": 1}

    @pytest.mark.asyncio
    async def test_max(self):
        """Test max aggregate function."""
        runner = Runner("unwind [3, 1, 4, 1, 5, 9] as n return max(n) as maximum")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"maximum": 9}

    @pytest.mark.asyncio
    async def test_min_with_grouped_values(self):
        """Test min with grouped values."""
        runner = Runner(
            "unwind [1, 1, 2, 2] as i unwind [10, 20, 30, 40] as j return i, min(j) as minimum"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"i": 1, "minimum": 10}
        assert results[1] == {"i": 2, "minimum": 10}

    @pytest.mark.asyncio
    async def test_max_with_grouped_values(self):
        """Test max with grouped values."""
        runner = Runner(
            "unwind [1, 1, 2, 2] as i unwind [10, 20, 30, 40] as j return i, max(j) as maximum"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"i": 1, "maximum": 40}
        assert results[1] == {"i": 2, "maximum": 40}

    @pytest.mark.asyncio
    async def test_min_with_null(self):
        """Test min with null."""
        runner = Runner("return min(null) as minimum")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"minimum": None}

    @pytest.mark.asyncio
    async def test_max_with_null(self):
        """Test max with null."""
        runner = Runner("return max(null) as maximum")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"maximum": None}

    @pytest.mark.asyncio
    async def test_min_with_strings(self):
        """Test min with string values."""
        runner = Runner(
            'unwind ["cherry", "apple", "banana"] as s return min(s) as minimum'
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"minimum": "apple"}

    @pytest.mark.asyncio
    async def test_max_with_strings(self):
        """Test max with string values."""
        runner = Runner(
            'unwind ["cherry", "apple", "banana"] as s return max(s) as maximum'
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"maximum": "cherry"}

    @pytest.mark.asyncio
    async def test_min_and_max_together(self):
        """Test min and max together."""
        runner = Runner(
            "unwind [3, 1, 4, 1, 5, 9] as n return min(n) as minimum, max(n) as maximum"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"minimum": 1, "maximum": 9}

    @pytest.mark.asyncio
    async def test_with_and_return(self):
        """Test with and return."""
        runner = Runner("with 1 as a return a")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"a": 1}

    def test_nested_aggregate_functions(self):
        """Test nested aggregate functions throw error."""
        with pytest.raises(Exception, match="Aggregate functions cannot be nested"):
            Runner("unwind [1, 2, 3, 4] as i return sum(sum(i)) as sum")

    @pytest.mark.asyncio
    async def test_with_and_return_with_unwind(self):
        """Test with and return with unwind."""
        runner = Runner("with [1, 2, 3] as a unwind a as b return b as renamed")
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"renamed": 1}
        assert results[1] == {"renamed": 2}
        assert results[2] == {"renamed": 3}

    @pytest.mark.asyncio
    async def test_predicate_function(self):
        """Test predicate function."""
        runner = Runner("RETURN sum(n in [1, 2, 3] | n where n > 1) as sum")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"sum": 5}

    @pytest.mark.asyncio
    async def test_predicate_without_where(self):
        """Test predicate without where."""
        runner = Runner("RETURN sum(n in [1, 2, 3] | n) as sum")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"sum": 6}

    @pytest.mark.asyncio
    async def test_predicate_with_return_expression(self):
        """Test predicate with return expression."""
        runner = Runner("RETURN sum(n in [1+2+3, 2, 3] | n^2) as sum")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"sum": 49}

    @pytest.mark.asyncio
    async def test_range_function(self):
        """Test range function."""
        runner = Runner("RETURN range(1, 3) as range")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"range": [1, 2, 3]}

    @pytest.mark.asyncio
    async def test_list_comprehension_with_mapping(self):
        """Test list comprehension with mapping expression."""
        runner = Runner("RETURN [n IN [1, 2, 3] | n * 2] AS doubled")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"doubled": [2, 4, 6]}

    @pytest.mark.asyncio
    async def test_list_comprehension_with_where_filter(self):
        """Test list comprehension with WHERE filter."""
        runner = Runner("RETURN [n IN [1, 2, 3, 4, 5] WHERE n > 2] AS filtered")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"filtered": [3, 4, 5]}

    @pytest.mark.asyncio
    async def test_list_comprehension_with_where_and_mapping(self):
        """Test list comprehension with WHERE and mapping."""
        runner = Runner("RETURN [n IN [1, 2, 3, 4] WHERE n > 1 | n ^ 2] AS result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": [4, 9, 16]}

    @pytest.mark.asyncio
    async def test_list_comprehension_identity_no_where_no_mapping(self):
        """Test list comprehension identity (no WHERE, no mapping)."""
        runner = Runner("RETURN [n IN [10, 20, 30]] AS result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": [10, 20, 30]}

    @pytest.mark.asyncio
    async def test_list_comprehension_with_variable_reference(self):
        """Test list comprehension with variable reference."""
        runner = Runner("WITH [1, 2, 3] AS nums RETURN [n IN nums | n + 10] AS result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": [11, 12, 13]}

    @pytest.mark.asyncio
    async def test_list_comprehension_with_property_access(self):
        """Test list comprehension with property access."""
        runner = Runner(
            'WITH [{name: "Alice", age: 30}, {name: "Bob", age: 25}] AS people '
            'RETURN [p IN people | p.name] AS names'
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"names": ["Alice", "Bob"]}

    @pytest.mark.asyncio
    async def test_list_comprehension_with_function_source(self):
        """Test list comprehension with function as source."""
        runner = Runner("RETURN [n IN range(1, 5) WHERE n > 3 | n * 10] AS result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": [40, 50]}

    @pytest.mark.asyncio
    async def test_list_comprehension_with_size(self):
        """Test list comprehension composed with size."""
        runner = Runner(
            "RETURN size([n IN [1, 2, 3, 4, 5] WHERE n > 2]) AS count"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"count": 3}

    @pytest.mark.asyncio
    async def test_range_function_with_unwind_and_case(self):
        """Test range function with unwind and case."""
        runner = Runner(
            "unwind range(1, 3) as num return case when num > 1 then num else null end as ret"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"ret": None}
        assert results[1] == {"ret": 2}
        assert results[2] == {"ret": 3}

    @pytest.mark.asyncio
    async def test_case_without_else_returns_null_when_no_match(self):
        """Test case without else returns null when no branch matches."""
        runner = Runner(
            "unwind range(1, 3) as num return case when num > 1 then num end as ret"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"ret": None}
        assert results[1] == {"ret": 2}
        assert results[2] == {"ret": 3}

    @pytest.mark.asyncio
    async def test_size_function(self):
        """Test size function."""
        runner = Runner("RETURN size([1, 2, 3]) as size")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"size": 3}

    @pytest.mark.asyncio
    async def test_rand_and_round_functions(self):
        """Test rand and round functions."""
        runner = Runner("RETURN round(rand() * 10) as rand")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0]["rand"] <= 10

    @pytest.mark.asyncio
    async def test_log_function(self):
        """Test log function (natural logarithm)."""
        import math
        runner = Runner("WITH 10 AS n RETURN log(n) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0]["result"] == pytest.approx(math.log(10))

    @pytest.mark.asyncio
    async def test_log_of_one_is_zero(self):
        """Test log(1) is 0."""
        runner = Runner("RETURN log(1) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0]["result"] == 0

    @pytest.mark.asyncio
    async def test_log10_function(self):
        """Test log10 function."""
        runner = Runner("WITH 1000 AS n RETURN log10(n) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0]["result"] == pytest.approx(3)

    @pytest.mark.asyncio
    async def test_pow_function(self):
        """Test pow function."""
        runner = Runner("WITH 2 AS b, 3 AS e RETURN pow(b, e) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0]["result"] == 8

    @pytest.mark.asyncio
    async def test_pow_with_fractional_exponent(self):
        """Test pow with fractional exponent (square root)."""
        runner = Runner("RETURN pow(9, 0.5) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0]["result"] == pytest.approx(3)

    @pytest.mark.asyncio
    async def test_log_with_null_returns_null(self):
        """Test log with null returns null."""
        runner = Runner("RETURN log(null) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_log10_with_null_returns_null(self):
        """Test log10 with null returns null."""
        runner = Runner("RETURN log10(null) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_pow_with_null_returns_null(self):
        """Test pow with null returns null."""
        runner = Runner("RETURN pow(null, 2) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_split_function(self):
        """Test split function."""
        runner = Runner('RETURN split("a,b,c", ",") as split')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"split": ["a", "b", "c"]}

    @pytest.mark.asyncio
    async def test_f_string(self):
        """Test f-string."""
        runner = Runner(
            'with range(1,3) as numbers RETURN f"hello {sum(n in numbers | n)}" as f'
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"f": "hello 6"}

    @pytest.mark.asyncio
    async def test_aggregated_with_and_return(self):
        """Test aggregated with and return."""
        runner = Runner(
            """
            unwind [1, 1, 2, 2] as i
            unwind range(1, 3) as j
            with i, sum(j) as sum
            return i, sum
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"i": 1, "sum": 12}
        assert results[1] == {"i": 2, "sum": 12}

    @pytest.mark.asyncio
    async def test_unwind_null_produces_zero_rows(self):
        """Test that UNWIND null produces zero rows."""
        runner = Runner("WITH null AS x UNWIND x AS i RETURN i")
        await runner.run()
        results = runner.results
        assert len(results) == 0

    @pytest.mark.asyncio
    async def test_unwind_null_in_pipeline_preserves_no_rows(self):
        """Test that UNWIND null stops the pipeline producing no rows."""
        runner = Runner(
            """
            WITH null AS arr
            UNWIND arr AS i
            UNWIND [1, 2] AS j
            RETURN i, j
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 0

    @pytest.mark.asyncio
    async def test_aggregated_with_on_empty_result_set(self):
        """Test aggregated with on empty result set does not crash."""
        runner = Runner(
            """
            unwind [] as i
            unwind [1, 2] as j
            with i, count(j) as cnt
            return i, cnt
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 0

    @pytest.mark.asyncio
    async def test_aggregated_with_using_collect_and_return(self):
        """Test aggregated with using collect and return."""
        runner = Runner(
            """
            unwind [1, 1, 2, 2] as i
            unwind range(1, 3) as j
            with i, collect(j) as collected
            return i, collected
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"i": 1, "collected": [1, 2, 3, 1, 2, 3]}
        assert results[1] == {"i": 2, "collected": [1, 2, 3, 1, 2, 3]}

    @pytest.mark.asyncio
    async def test_collect_distinct(self):
        """Test collect distinct."""
        runner = Runner(
            """
            unwind [1, 1, 2, 2] as i
            unwind range(1, 3) as j
            with i, collect(distinct j) as collected
            return i, collected
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"i": 1, "collected": [1, 2, 3]}
        assert results[1] == {"i": 2, "collected": [1, 2, 3]}

    @pytest.mark.asyncio
    async def test_collect_distinct_with_associative_array(self):
        """Test collect distinct with associative array."""
        runner = Runner(
            """
            unwind [1, 1, 2, 2] as i
            unwind range(1, 3) as j
            with i, collect(distinct {j: j}) as collected
            return i, collected
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"i": 1, "collected": [{"j": 1}, {"j": 2}, {"j": 3}]}
        assert results[1] == {"i": 2, "collected": [{"j": 1}, {"j": 2}, {"j": 3}]}

    @pytest.mark.asyncio
    async def test_collect_ignores_null_values(self):
        """Test collect skips null values."""
        runner = Runner(
            """
            unwind [1, null, 2, null, 3] as x
            return collect(x) as collected
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"collected": [1, 2, 3]}

    @pytest.mark.asyncio
    async def test_collect_distinct_ignores_null_values(self):
        """Test collect distinct skips null values."""
        runner = Runner(
            """
            unwind [1, null, 1, null, 2] as x
            return collect(distinct x) as collected
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"collected": [1, 2]}

    @pytest.mark.asyncio
    async def test_return_distinct(self):
        """Test return distinct."""
        runner = Runner(
            """
            unwind [1, 1, 2, 2, 3, 3] as i
            return distinct i
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"i": 1}
        assert results[1] == {"i": 2}
        assert results[2] == {"i": 3}

    @pytest.mark.asyncio
    async def test_return_distinct_with_multiple_expressions(self):
        """Test return distinct with multiple expressions."""
        runner = Runner(
            """
            unwind [1, 1, 2, 2] as i
            unwind [10, 10, 20, 20] as j
            return distinct i, j
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 4
        assert results[0] == {"i": 1, "j": 10}
        assert results[1] == {"i": 1, "j": 20}
        assert results[2] == {"i": 2, "j": 10}
        assert results[3] == {"i": 2, "j": 20}

    @pytest.mark.asyncio
    async def test_with_distinct(self):
        """Test with distinct."""
        runner = Runner(
            """
            unwind [1, 1, 2, 2, 3, 3] as i
            with distinct i as i
            return i
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"i": 1}
        assert results[1] == {"i": 2}
        assert results[2] == {"i": 3}

    @pytest.mark.asyncio
    async def test_with_distinct_and_aggregation(self):
        """Test with distinct followed by aggregation."""
        runner = Runner(
            """
            unwind [1, 1, 2, 2] as i
            with distinct i as i
            return sum(i) as total
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"total": 3}

    @pytest.mark.asyncio
    async def test_return_distinct_with_strings(self):
        """Test return distinct with strings."""
        runner = Runner(
            """
            unwind ["a", "b", "a", "c", "b"] as x
            return distinct x
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"x": "a"}
        assert results[1] == {"x": "b"}
        assert results[2] == {"x": "c"}

    @pytest.mark.asyncio
    async def test_join_function(self):
        """Test join function."""
        runner = Runner('RETURN join(["a", "b", "c"], ",") as join')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"join": "a,b,c"}

    @pytest.mark.asyncio
    async def test_join_function_with_empty_array(self):
        """Test join function with empty array."""
        runner = Runner('RETURN join([], ",") as join')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"join": ""}

    @pytest.mark.asyncio
    async def test_tojson_function(self):
        """Test tojson function."""
        runner = Runner("RETURN tojson('{\"a\": 1, \"b\": 2}') as tojson")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"tojson": {"a": 1, "b": 2}}

    @pytest.mark.asyncio
    async def test_tojson_function_with_lookup(self):
        """Test tojson function with lookup."""
        runner = Runner("RETURN tojson('{\"a\": 1, \"b\": 2}').a as tojson")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"tojson": 1}

    @pytest.mark.asyncio
    async def test_replace_function(self):
        """Test replace function."""
        runner = Runner('RETURN replace("hello", "l", "x") as replace')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"replace": "hexxo"}

    @pytest.mark.asyncio
    async def test_string_distance_function(self):
        """Test string_distance function."""
        runner = Runner('RETURN string_distance("kitten", "sitting") as dist')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0]["dist"] == pytest.approx(3 / 7)

    @pytest.mark.asyncio
    async def test_string_distance_function_with_identical_strings(self):
        """Test string_distance function with identical strings."""
        runner = Runner('RETURN string_distance("hello", "hello") as dist')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"dist": 0}

    @pytest.mark.asyncio
    async def test_string_distance_function_with_empty_string(self):
        """Test string_distance function with empty string."""
        runner = Runner('RETURN string_distance("", "abc") as dist')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"dist": 1}

    @pytest.mark.asyncio
    async def test_string_distance_function_with_both_empty_strings(self):
        """Test string_distance function with both empty strings."""
        runner = Runner('RETURN string_distance("", "") as dist')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"dist": 0}

    @pytest.mark.asyncio
    async def test_f_string_with_escaped_braces(self):
        """Test f-string with escaped braces."""
        runner = Runner(
            'with range(1,3) as numbers RETURN f"hello {{sum(n in numbers | n)}}" as f'
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"f": "hello {sum(n in numbers | n)}"}

    @pytest.mark.asyncio
    async def test_predicate_function_with_collection_from_lookup(self):
        """Test predicate function with collection from lookup."""
        runner = Runner("RETURN sum(n in tojson('{\"a\": [1, 2, 3]}').a | n) as sum")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"sum": 6}

    @pytest.mark.asyncio
    async def test_stringify_function(self):
        """Test stringify function."""
        runner = Runner("RETURN stringify({a: 1, b: 2}) as stringify")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"stringify": '{\n   "a": 1,\n   "b": 2\n}'}

    @pytest.mark.asyncio
    async def test_tostring_function_with_number(self):
        """Test toString function with a number."""
        runner = Runner("RETURN toString(42) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": "42"}

    @pytest.mark.asyncio
    async def test_tostring_function_with_boolean(self):
        """Test toString function with a boolean."""
        runner = Runner("RETURN toString(true) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": "true"}

    @pytest.mark.asyncio
    async def test_tostring_function_with_object(self):
        """Test toString function with an object."""
        runner = Runner("RETURN toString({a: 1}) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": '{"a": 1}'}

    @pytest.mark.asyncio
    async def test_tolower_function(self):
        """Test toLower function."""
        runner = Runner('RETURN toLower("Hello World") as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": "hello world"}

    @pytest.mark.asyncio
    async def test_tolower_function_with_all_uppercase(self):
        """Test toLower function with all uppercase."""
        runner = Runner('RETURN toLower("FOO BAR") as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": "foo bar"}

    @pytest.mark.asyncio
    async def test_trim_function(self):
        """Test trim function."""
        runner = Runner('RETURN trim("  hello  ") as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": "hello"}

    @pytest.mark.asyncio
    async def test_trim_function_with_tabs_and_newlines(self):
        """Test trim function with tabs and newlines."""
        runner = Runner('WITH "\tfoo\n" AS s RETURN trim(s) as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": "foo"}

    @pytest.mark.asyncio
    async def test_trim_function_with_no_whitespace(self):
        """Test trim function with no whitespace."""
        runner = Runner('RETURN trim("hello") as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": "hello"}

    @pytest.mark.asyncio
    async def test_trim_function_with_empty_string(self):
        """Test trim function with empty string."""
        runner = Runner('RETURN trim("") as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": ""}

    @pytest.mark.asyncio
    async def test_substring_function_with_start_and_length(self):
        """Test substring function with start and length."""
        runner = Runner('RETURN substring("hello", 1, 3) as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": "ell"}

    @pytest.mark.asyncio
    async def test_substring_function_with_start_only(self):
        """Test substring function with start only."""
        runner = Runner('RETURN substring("hello", 2) as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": "llo"}

    @pytest.mark.asyncio
    async def test_substring_function_with_zero_start(self):
        """Test substring function with zero start."""
        runner = Runner('RETURN substring("hello", 0, 5) as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": "hello"}

    @pytest.mark.asyncio
    async def test_substring_function_with_zero_length(self):
        """Test substring function with zero length."""
        runner = Runner('RETURN substring("hello", 1, 0) as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": ""}

    # --- Null propagation tests ---

    @pytest.mark.asyncio
    async def test_tolower_with_null_returns_null(self):
        """Test toLower with null returns null."""
        runner = Runner("RETURN toLower(null) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_trim_with_null_returns_null(self):
        """Test trim with null returns null."""
        runner = Runner("RETURN trim(null) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_replace_with_null_returns_null(self):
        """Test replace with null returns null."""
        runner = Runner("RETURN replace(null, 'a', 'b') as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_substring_with_null_returns_null(self):
        """Test substring with null returns null."""
        runner = Runner("RETURN substring(null, 0, 3) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_split_with_null_returns_null(self):
        """Test split with null returns null."""
        runner = Runner("RETURN split(null, ',') as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_size_with_null_returns_null(self):
        """Test size with null returns null."""
        runner = Runner("RETURN size(null) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_round_with_null_returns_null(self):
        """Test round with null returns null."""
        runner = Runner("RETURN round(null) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_round_with_precision(self):
        """Test round with an optional precision argument."""
        runner = Runner(
            "RETURN round(3.14159, 2) AS a, round(3.14159, 3) AS b, "
            "round(3.7, 0) AS c, round(2.5, 0) AS d"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"a": 3.14, "b": 3.142, "c": 4, "d": 3}

    @pytest.mark.asyncio
    async def test_round_precision_half_away_from_zero(self):
        """Test round with precision rounds half away from zero."""
        runner = Runner(
            "WITH -1.25 AS x, -2.5 AS y "
            "RETURN round(1.25, 1) AS a, round(x, 1) AS b, round(y, 0) AS c"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"a": 1.3, "b": -1.3, "c": -3}

    @pytest.mark.asyncio
    async def test_round_with_precision_and_null_returns_null(self):
        """Test round with precision and a null argument returns null."""
        runner = Runner("RETURN round(null, 2) AS a, round(3.14159, null) AS b")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"a": None, "b": None}

    @pytest.mark.asyncio
    async def test_round_with_non_integer_precision_throws(self):
        """Test round with a non-integer precision raises an error."""
        runner = Runner("RETURN round(3.14159, 1.5) AS result")
        with pytest.raises(ValueError, match="Invalid precision argument for round function"):
            await runner.run()

    @pytest.mark.asyncio
    async def test_join_with_null_returns_null(self):
        """Test join with null returns null."""
        runner = Runner("RETURN join(null, ',') as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_string_distance_with_null_returns_null(self):
        """Test string_distance with null returns null."""
        runner = Runner("RETURN string_distance(null, 'hello') as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_stringify_with_null_returns_null(self):
        """Test stringify with null returns null."""
        runner = Runner("RETURN stringify(null) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_tojson_with_null_returns_null(self):
        """Test tojson with null returns null."""
        runner = Runner("RETURN tojson(null) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_range_with_null_returns_null(self):
        """Test range with null returns null."""
        runner = Runner("RETURN range(null, 5) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_tostring_with_null_returns_null(self):
        """Test toString with null returns null."""
        runner = Runner("RETURN toString(null) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_keys_with_null_returns_null(self):
        """Test keys with null returns null."""
        runner = Runner("RETURN keys(null) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_associative_array_with_key_which_is_keyword(self):
        """Test associative array with key which is keyword."""
        runner = Runner("RETURN {return: 1} as aa")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"aa": {"return": 1}}

    @pytest.mark.asyncio
    async def test_lookup_which_is_keyword(self):
        """Test lookup which is keyword."""
        runner = Runner("RETURN {return: 1}.return as aa")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"aa": 1}

    @pytest.mark.asyncio
    async def test_lookup_which_is_keyword_with_bracket_notation(self):
        """Test lookup which is keyword with bracket notation."""
        runner = Runner('RETURN {return: 1}["return"] as aa')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"aa": 1}

    @pytest.mark.asyncio
    async def test_return_with_expression_alias_which_starts_with_keyword(self):
        """Test return with expression alias which starts with keyword."""
        runner = Runner('RETURN 1 as return1, ["hello", "world"] as notes')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"return1": 1, "notes": ["hello", "world"]}

    @pytest.mark.asyncio
    async def test_lookup_missing_property_returns_null(self):
        """Test that accessing a missing property returns null instead of raising KeyError."""
        runner = Runner('RETURN {a: 1}.b as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_lookup_missing_property_bracket_notation_returns_null(self):
        """Test that bracket notation on a missing property returns null."""
        runner = Runner('RETURN {a: 1}["b"] as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_lookup_missing_property_with_coalesce(self):
        """Test coalesce with a missing property lookup."""
        runner = Runner('RETURN coalesce({a: 1}.b, "default") as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": "default"}

    @pytest.mark.asyncio
    async def test_lookup_on_null_returns_null(self):
        """Test that lookup on null returns null."""
        runner = Runner('WITH null as obj RETURN obj.x as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_return_with_where_clause(self):
        """Test return with where clause."""
        runner = Runner("unwind range(1,100) as n with n return n where n >= 20 and n <= 30")
        await runner.run()
        results = runner.results
        assert len(results) == 11
        assert results[0] == {"n": 20}
        assert results[10] == {"n": 30}

    @pytest.mark.asyncio
    async def test_return_with_where_clause_and_expression_alias(self):
        """Test return with where clause and expression alias."""
        runner = Runner(
            "unwind range(1,100) as n with n return n as number where n >= 20 and n <= 30"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 11
        assert results[0] == {"number": 20}
        assert results[10] == {"number": 30}

    @pytest.mark.asyncio
    async def test_aggregated_return_with_where_clause(self):
        """Test aggregated return with where clause."""
        runner = Runner(
            "unwind range(1,100) as n with n where n >= 20 and n <= 30 return sum(n) as sum"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"sum": 275}

    @pytest.mark.asyncio
    async def test_chained_aggregated_return_with_where_clause(self):
        """Test chained aggregated return with where clause."""
        runner = Runner(
            """
            unwind [1, 1, 2, 2] as i
            unwind range(1, 4) as j
            return i, sum(j) as sum
            where i = 1
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"i": 1, "sum": 20}

    @pytest.mark.asyncio
    async def test_aggregated_with_compound_any_where_clause(self):
        """Test aggregated WITH with compound any() WHERE clause."""
        runner = Runner(
            """
            UNWIND [
                { user: 'a', cert: 'CFA Charterholder' },
                { user: 'a', cert: 'CAIA Charterholder' },
                { user: 'b', cert: 'CFA Charterholder' },
                { user: 'c', cert: 'CAIA Charterholder' }
            ] AS row
            WITH row.user AS user, collect(row.cert) AS certs
            WHERE any(name IN certs WHERE name CONTAINS 'CFA Charterholder')
              AND any(name IN certs WHERE name CONTAINS 'CAIA Charterholder')
            RETURN user, certs
            ORDER BY user
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {
            "user": "a",
            "certs": ["CFA Charterholder", "CAIA Charterholder"],
        }


    @pytest.mark.asyncio
    async def test_predicate_function_with_collection_from_function(self):
        """Test predicate function with collection from function."""
        runner = Runner(
            """
            unwind range(1, 10) as i
            unwind range(1, 10) as j
            return i, sum(j), avg(j), sum(n in collect(j) | n) as sum
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 10
        assert results[0] == {"i": 1, "expr1": 55, "expr2": 5.5, "sum": 55}

    @pytest.mark.asyncio
    async def test_limit(self):
        """Test limit."""
        runner = Runner(
            """
            unwind range(1, 10) as i
            unwind range(1, 10) as j
            limit 5
            return j
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 50

    @pytest.mark.asyncio
    async def test_limit_as_last_operation(self):
        """Test limit as the last operation after return."""
        runner = Runner(
            """
            unwind range(1, 10) as i
            return i
            limit 5
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 5

    @pytest.mark.asyncio
    async def test_with_with_limit(self):
        """Test WITH with LIMIT."""
        runner = Runner("""
            unwind range(1, 100) as x
            with x limit 5
            return x
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 5

    @pytest.mark.asyncio
    async def test_with_distinct_with_limit(self):
        """Test WITH DISTINCT with LIMIT."""
        runner = Runner("""
            unwind [1, 2, 3, 4, 5, 1, 2, 3, 4, 5] as x
            with distinct x limit 3
            return x
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 3

    @pytest.mark.asyncio
    async def test_range_lookup(self):
        """Test range lookup."""
        runner = Runner(
            """
            with range(1, 10) as numbers
            return
                numbers[:] as subset1,
                numbers[0:3] as subset2,
                numbers[:-2] as subset3
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {
            "subset1": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
            "subset2": [1, 2, 3],
            "subset3": [1, 2, 3, 4, 5, 6, 7, 8],
        }

    @pytest.mark.asyncio
    async def test_return_minus_1(self):
        """Test return -1."""
        runner = Runner("return -1 as num")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"num": -1}

    @pytest.mark.asyncio
    async def test_unwind_range_lookup(self):
        """Test unwind range lookup."""
        runner = Runner(
            """
            with range(1,10) as arr
            unwind arr[2:-2] as a
            return a
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 6
        assert results[0] == {"a": 3}
        assert results[5] == {"a": 8}

    @pytest.mark.asyncio
    async def test_range_with_size(self):
        """Test range with size."""
        runner = Runner(
            """
            with range(1,10) as data
            return range(0, size(data)-1) as indices
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"indices": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]}

    @pytest.mark.asyncio
    async def test_keys_function(self):
        """Test keys function."""
        runner = Runner('RETURN keys({name: "Alice", age: 30}) as keys')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"keys": ["name", "age"]}

    @pytest.mark.asyncio
    async def test_properties_function_with_map(self):
        """Test properties function with a plain map."""
        runner = Runner('RETURN properties({name: "Alice", age: 30}) as props')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"props": {"name": "Alice", "age": 30}}

    @pytest.mark.asyncio
    async def test_properties_function_with_node(self):
        """Test properties function with a graph node."""
        await Runner(
            """
            CREATE VIRTUAL (:Animal) AS {
                UNWIND [
                    {id: 1, name: 'Dog', legs: 4},
                    {id: 2, name: 'Cat', legs: 4}
                ] AS record
                RETURN record.id AS id, record.name AS name, record.legs AS legs
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (a:Animal)
            RETURN properties(a) AS props
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0] == {"props": {"name": "Dog", "legs": 4}}
        assert results[1] == {"props": {"name": "Cat", "legs": 4}}

    @pytest.mark.asyncio
    async def test_properties_function_with_null(self):
        """Test properties function with null."""
        runner = Runner("RETURN properties(null) as props")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"props": None}

    @pytest.mark.asyncio
    async def test_nodes_function(self):
        """Test nodes function with a graph path."""
        await Runner(
            """
            CREATE VIRTUAL (:City) AS {
                UNWIND [
                    {id: 1, name: 'New York'},
                    {id: 2, name: 'Boston'}
                ] AS record
                RETURN record.id AS id, record.name AS name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:City)-[:CONNECTED_TO]-(:City) AS {
                UNWIND [
                    {left_id: 1, right_id: 2}
                ] AS record
                RETURN record.left_id AS left_id, record.right_id AS right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH p=(:City)-[:CONNECTED_TO]-(:City)
            RETURN nodes(p) AS cities
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 1
        assert len(results[0]["cities"]) == 2
        assert results[0]["cities"][0]["id"] == 1
        assert results[0]["cities"][0]["name"] == "New York"
        assert results[0]["cities"][1]["id"] == 2
        assert results[0]["cities"][1]["name"] == "Boston"

    @pytest.mark.asyncio
    async def test_relationships_function(self):
        """Test relationships function with a graph path."""
        await Runner(
            """
            CREATE VIRTUAL (:City) AS {
                UNWIND [
                    {id: 1, name: 'New York'},
                    {id: 2, name: 'Boston'}
                ] AS record
                RETURN record.id AS id, record.name AS name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:City)-[:CONNECTED_TO]-(:City) AS {
                UNWIND [
                    {left_id: 1, right_id: 2, distance: 190}
                ] AS record
                RETURN record.left_id AS left_id, record.right_id AS right_id, record.distance AS distance
            }
            """
        ).run()
        match = Runner(
            """
            MATCH p=(:City)-[:CONNECTED_TO]-(:City)
            RETURN relationships(p) AS rels
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 1
        assert len(results[0]["rels"]) == 1
        assert results[0]["rels"][0]["type"] == "CONNECTED_TO"
        assert results[0]["rels"][0]["properties"]["distance"] == 190

    @pytest.mark.asyncio
    async def test_return_whole_node_does_not_leak_internal_label_key(self):
        """`RETURN n` should not surface the internal `_label` key."""
        await Runner(
            """
            CREATE VIRTUAL (:City) AS {
                UNWIND [
                    {id: 1, name: 'New York'},
                    {id: 2, name: 'Boston'}
                ] AS record
                RETURN record.id AS id, record.name AS name
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (c:City)
            RETURN c
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2
        for row in results:
            assert "_label" not in row["c"]
            assert "id" in row["c"]
            assert "name" in row["c"]
        # `labels()` must still work even though `_label` is hidden from RETURN.
        labels_match = Runner(
            """
            MATCH (c:City)
            RETURN labels(c) AS labels
            """
        )
        await labels_match.run()
        assert labels_match.results[0]["labels"] == ["City"]

    @pytest.mark.asyncio
    async def test_nodes_function_with_null(self):
        """Test nodes function with null."""
        runner = Runner("RETURN nodes(null) as n")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"n": []}

    @pytest.mark.asyncio
    async def test_relationships_function_with_null(self):
        """Test relationships function with null."""
        runner = Runner("RETURN relationships(null) as r")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"r": []}

    @pytest.mark.asyncio
    async def test_type_function(self):
        """Test type function."""
        runner = Runner(
            """
            RETURN type(123) as type1,
                   type("hello") as type2,
                   type([1, 2, 3]) as type3,
                   type({a: 1, b: 2}) as type4,
                   type(null) as type5
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {
            "type1": "number",
            "type2": "string",
            "type3": "array",
            "type4": "object",
            "type5": "null",
        }

    @pytest.mark.asyncio
    async def test_equality_comparison(self):
        """Test equality comparison."""
        runner = Runner(
            """
            unwind range(1,10) as i
            return i=5 as `isEqual`, i<>5 as `isNotEqual`
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 10
        for index, result in enumerate(results):
            if index + 1 == 5:
                assert result == {"isEqual": 1, "isNotEqual": 0}
            else:
                assert result == {"isEqual": 0, "isNotEqual": 1}

    @pytest.mark.asyncio
    async def test_create_node_operation(self):
        """Test create node operation."""
        runner = Runner(
            """
            CREATE VIRTUAL (:TestPerson) AS {
                with 1 as x
                RETURN x
            }
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 0

    @pytest.mark.asyncio
    async def test_create_node_and_match_operations(self):
        """Test create node and match operations."""
        create = Runner(
            """
            CREATE VIRTUAL (:MatchPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        )
        await create.run()
        match = Runner("MATCH (n:MatchPerson) RETURN n")
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0]["n"] is not None
        assert results[0]["n"]["id"] == 1
        assert results[0]["n"]["name"] == "Person 1"
        assert results[1]["n"] is not None
        assert results[1]["n"]["id"] == 2
        assert results[1]["n"]["name"] == "Person 2"

    @pytest.mark.asyncio
    async def test_complex_match_operation(self):
        """Test complex match operation."""
        await Runner(
            """
            CREATE VIRTUAL (:AgePerson) AS {
                unwind [
                    {id: 1, name: 'Person 1', age: 30},
                    {id: 2, name: 'Person 2', age: 25},
                    {id: 3, name: 'Person 3', age: 35}
                ] as record
                RETURN record.id as id, record.name as name, record.age as age
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (n:AgePerson)
            WHERE n.age > 29
            RETURN n.name AS name, n.age AS age
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0] == {"name": "Person 1", "age": 30}
        assert results[1] == {"name": "Person 3", "age": 35}

    @pytest.mark.asyncio
    async def test_match(self):
        """Test match operation."""
        await Runner(
            """
            CREATE VIRTUAL (:SimplePerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (n:SimplePerson)
            RETURN n.name AS name
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0] == {"name": "Person 1"}
        assert results[1] == {"name": "Person 2"}

    @pytest.mark.asyncio
    async def test_match_with_nested_join(self):
        """Test match with nested join."""
        await Runner(
            """
            CREATE VIRTUAL (:JoinPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (a:JoinPerson), (b:JoinPerson)
            WHERE a.id <> b.id
            RETURN a.name AS name1, b.name AS name2
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0] == {"name1": "Person 1", "name2": "Person 2"}
        assert results[1] == {"name1": "Person 2", "name2": "Person 1"}

    @pytest.mark.asyncio
    async def test_match_with_graph_pattern(self):
        """Test match with graph pattern."""
        await Runner(
            """
            CREATE VIRTUAL (:User) AS {
                UNWIND [
                    {id: 1, name: 'User 1', manager_id: null},
                    {id: 2, name: 'User 2', manager_id: 1},
                    {id: 3, name: 'User 3', manager_id: 1},
                    {id: 4, name: 'User 4', manager_id: 2}
                ] AS record
                RETURN record.id AS id, record.name AS name, record.manager_id AS manager_id
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:User)-[:MANAGED_BY]-(:User) AS {
                UNWIND [
                    {id: 1, manager_id: null},
                    {id: 2, manager_id: 1},
                    {id: 3, manager_id: 1},
                    {id: 4, manager_id: 2}
                ] AS record
                RETURN record.id AS left_id, record.manager_id AS right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (user:User)-[r:MANAGED_BY]-(manager:User)
            RETURN user.name AS user, manager.name AS manager
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 3
        assert results[0] == {"user": "User 2", "manager": "User 1"}
        assert results[1] == {"user": "User 3", "manager": "User 1"}
        assert results[2] == {"user": "User 4", "manager": "User 2"}

    @pytest.mark.asyncio
    async def test_match_with_multiple_hop_graph_pattern(self):
        """Test match with multiple hop graph pattern."""
        await Runner(
            """
            CREATE VIRTUAL (:HopPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'},
                    {id: 3, name: 'Person 3'},
                    {id: 4, name: 'Person 4'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:HopPerson)-[:KNOWS]-(:HopPerson) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 3}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (a:HopPerson)-[:KNOWS*]-(c:HopPerson)
            RETURN a.name AS name1, c.name AS name2
            """
        )
        await match.run()
        results = match.results
        # With * meaning 0+ hops, each person also matches itself (zero-hop)
        # Person 1→1, 1→2, 1→3, Person 2→2, 2→3, Person 3→3 + bidirectional = 7
        assert len(results) == 7

    @pytest.mark.asyncio
    async def test_match_with_double_graph_pattern(self):
        """Test match with double graph pattern."""
        await Runner(
            """
            CREATE VIRTUAL (:DoublePerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'},
                    {id: 3, name: 'Person 3'},
                    {id: 4, name: 'Person 4'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:DoublePerson)-[:KNOWS]-(:DoublePerson) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 3},
                    {left_id: 3, right_id: 4}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (a:DoublePerson)-[:KNOWS]-(b:DoublePerson)-[:KNOWS]-(c:DoublePerson)
            RETURN a.name AS name1, b.name AS name2, c.name AS name3
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0] == {"name1": "Person 1", "name2": "Person 2", "name3": "Person 3"}
        assert results[1] == {"name1": "Person 2", "name2": "Person 3", "name3": "Person 4"}

    @pytest.mark.asyncio
    async def test_match_with_referenced_to_previous_variable(self):
        """Test match with referenced to previous variable."""
        await Runner(
            """
            CREATE VIRTUAL (:RefPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'},
                    {id: 3, name: 'Person 3'},
                    {id: 4, name: 'Person 4'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:RefPerson)-[:KNOWS]-(:RefPerson) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 3},
                    {left_id: 3, right_id: 4}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (a:RefPerson)-[:KNOWS]-(b:RefPerson)
            MATCH (b)-[:KNOWS]-(c:RefPerson)
            RETURN a.name AS name1, b.name AS name2, c.name AS name3
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0] == {"name1": "Person 1", "name2": "Person 2", "name3": "Person 3"}
        assert results[1] == {"name1": "Person 2", "name2": "Person 3", "name3": "Person 4"}

    @pytest.mark.asyncio
    async def test_match_with_aggregated_with_and_subsequent_match(self):
        """Test match with aggregated WITH followed by another match using the same node reference."""
        await Runner(
            """
            CREATE VIRTUAL (:AggUser) AS {
                unwind [
                    {id: 1, name: 'Alice'},
                    {id: 2, name: 'Bob'},
                    {id: 3, name: 'Carol'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:AggUser)-[:KNOWS]-(:AggUser) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 1, right_id: 3}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:AggProject) AS {
                unwind [
                    {id: 1, name: 'Project A'},
                    {id: 2, name: 'Project B'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:AggUser)-[:WORKS_ON]-(:AggProject) AS {
                unwind [
                    {left_id: 1, right_id: 1},
                    {left_id: 1, right_id: 2}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (u:AggUser)-[:KNOWS]->(s:AggUser)
            WITH u, count(s) as acquaintances
            MATCH (u)-[:WORKS_ON]->(p:AggProject)
            RETURN u.name as name, acquaintances, collect(p.name) as projects
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 1
        assert results[0] == {
            "name": "Alice",
            "acquaintances": 2,
            "projects": ["Project A", "Project B"],
        }

    @pytest.mark.asyncio
    async def test_match_and_return_full_node(self):
        """Test match and return full node."""
        await Runner(
            """
            CREATE VIRTUAL (:FullPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (n:FullPerson)
            RETURN n
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0]["n"] is not None
        assert results[0]["n"]["id"] == 1
        assert results[0]["n"]["name"] == "Person 1"
        assert results[1]["n"] is not None
        assert results[1]["n"]["id"] == 2
        assert results[1]["n"]["name"] == "Person 2"

    @pytest.mark.asyncio
    async def test_call_operation_with_async_function(self):
        """Test call operation with async function."""
        runner = Runner("CALL calltestfunction() YIELD result RETURN result")
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"result": 1}
        assert results[1] == {"result": 2}
        assert results[2] == {"result": 3}

    @pytest.mark.asyncio
    async def test_call_operation_with_aggregation(self):
        """Test call operation with aggregation."""
        runner = Runner("CALL calltestfunction() YIELD result RETURN sum(result) as total")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"total": 6}

    @pytest.mark.asyncio
    async def test_call_operation_as_last_operation(self):
        """Test call operation as last operation."""
        runner = Runner("CALL calltestfunction()")
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"result": 1, "dummy": "a"}
        assert results[1] == {"result": 2, "dummy": "b"}
        assert results[2] == {"result": 3, "dummy": "c"}

    @pytest.mark.asyncio
    async def test_call_operation_as_last_operation_with_yield(self):
        """Test call operation as last operation with yield."""
        runner = Runner("CALL calltestfunction() YIELD result")
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"result": 1}
        assert results[1] == {"result": 2}
        assert results[2] == {"result": 3}

    def test_call_operation_with_no_yielded_expressions(self):
        """Test call operation with no yielded expressions throws error."""
        with pytest.raises(ValueError, match="CALL operations must have a YIELD clause"):
            Runner("CALL calltestfunctionnoobject() RETURN 1")

    @pytest.mark.asyncio
    async def test_return_graph_pattern(self):
        """Test return graph pattern."""
        await Runner(
            """
            CREATE VIRTUAL (:PatternPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:PatternPerson)-[:KNOWS]-(:PatternPerson) AS {
                unwind [
                    {left_id: 1, since: '2020-01-01', right_id: 2}
                ] as record
                RETURN record.left_id as left_id, record.since as since, record.right_id as right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH p=(:PatternPerson)-[:KNOWS]-(:PatternPerson)
            RETURN p AS pattern
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 1
        assert results[0]["pattern"] is not None
        assert len(results[0]["pattern"]) == 3

    @pytest.mark.asyncio
    async def test_circular_graph_pattern(self):
        """Test circular graph pattern."""
        await Runner(
            """
            CREATE VIRTUAL (:CircularPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:CircularPerson)-[:KNOWS]-(:CircularPerson) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 1}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH p=(:CircularPerson)-[:KNOWS]-(:CircularPerson)-[:KNOWS]-(:CircularPerson)
            RETURN p AS pattern
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2

    @pytest.mark.asyncio
    async def test_circular_graph_pattern_with_variable_length_should_not_revisit_nodes(self):
        """Test circular graph pattern with variable length should not revisit nodes."""
        await Runner(
            """
            CREATE VIRTUAL (:CircularVarPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:CircularVarPerson)-[:KNOWS]-(:CircularVarPerson) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 1}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH p=(:CircularVarPerson)-[:KNOWS*]-(:CircularVarPerson)
            RETURN p AS pattern
            """
        )
        await match.run()
        results = match.results
        # Circular graph 1↔2: cycles are skipped, only acyclic paths are returned
        assert len(results) == 6

    @pytest.mark.asyncio
    async def test_multi_hop_match_with_min_hops_constraint_star_1(self):
        """Test multi-hop match with min hops constraint *1.."""
        await Runner(
            """
            CREATE VIRTUAL (:MinHop1Person) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'},
                    {id: 3, name: 'Person 3'},
                    {id: 4, name: 'Person 4'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:MinHop1Person)-[:KNOWS]-(:MinHop1Person) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 3},
                    {left_id: 3, right_id: 4}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (a:MinHop1Person)-[:KNOWS*1..]->(b:MinHop1Person)
            RETURN a.name AS name1, b.name AS name2
            """
        )
        await match.run()
        results = match.results
        # *1.. means at least 1 hop, so no zero-hop (self) matches
        # Person 1: 1-hop to P2, 2-hop to P3, 3-hop to P4
        # Person 2: 1-hop to P3, 2-hop to P4
        # Person 3: 1-hop to P4
        # Person 4: no outgoing edges
        assert len(results) == 6
        assert results[0] == {"name1": "Person 1", "name2": "Person 2"}
        assert results[1] == {"name1": "Person 1", "name2": "Person 3"}
        assert results[2] == {"name1": "Person 1", "name2": "Person 4"}
        assert results[3] == {"name1": "Person 2", "name2": "Person 3"}
        assert results[4] == {"name1": "Person 2", "name2": "Person 4"}
        assert results[5] == {"name1": "Person 3", "name2": "Person 4"}

    @pytest.mark.asyncio
    async def test_multi_hop_match_with_min_hops_constraint_star_2(self):
        """Test multi-hop match with min hops constraint *2.."""
        await Runner(
            """
            CREATE VIRTUAL (:MinHop2Person) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'},
                    {id: 3, name: 'Person 3'},
                    {id: 4, name: 'Person 4'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:MinHop2Person)-[:KNOWS]-(:MinHop2Person) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 3},
                    {left_id: 3, right_id: 4}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (a:MinHop2Person)-[:KNOWS*2..]->(b:MinHop2Person)
            RETURN a.name AS name1, b.name AS name2
            """
        )
        await match.run()
        results = match.results
        # *2.. means at least 2 hops
        # Person 1: 2-hop to P3, 3-hop to P4
        # Person 2: 2-hop to P4
        assert len(results) == 3
        assert results[0] == {"name1": "Person 1", "name2": "Person 3"}
        assert results[1] == {"name1": "Person 1", "name2": "Person 4"}
        assert results[2] == {"name1": "Person 2", "name2": "Person 4"}

    @pytest.mark.asyncio
    async def test_multi_hop_match_with_variable_length_relationships(self):
        """Test multi-hop match with variable length relationships."""
        await Runner(
            """
            CREATE VIRTUAL (:MultiHopPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'},
                    {id: 3, name: 'Person 3'},
                    {id: 4, name: 'Person 4'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:MultiHopPerson)-[:KNOWS]-(:MultiHopPerson) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 3},
                    {left_id: 3, right_id: 4}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (a:MultiHopPerson)-[r:KNOWS*0..3]->(b:MultiHopPerson)
            RETURN a, r, b
            """
        )
        await match.run()
        results = match.results
        # With *0..3: Person 1 has 4 matches (0,1,2,3 hops), Person 2 has 3, Person 3 has 2, Person 4 has 1 = 10 total
        assert len(results) == 10

    @pytest.mark.asyncio
    async def test_return_match_pattern_with_variable_length_relationships(self):
        """Test return match pattern with variable length relationships."""
        await Runner(
            """
            CREATE VIRTUAL (:VarLenPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'},
                    {id: 3, name: 'Person 3'},
                    {id: 4, name: 'Person 4'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:VarLenPerson)-[:KNOWS]-(:VarLenPerson) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 3},
                    {left_id: 3, right_id: 4}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH p=(a:VarLenPerson)-[:KNOWS*0..3]->(b:VarLenPerson)
            RETURN p AS pattern
            """
        )
        await match.run()
        results = match.results
        # With *0..3: Person 1 has 4 matches (0,1,2,3 hops), Person 2 has 3, Person 3 has 2, Person 4 has 1 = 10 total
        assert len(results) == 10

    @pytest.mark.asyncio
    async def test_statement_with_graph_pattern_in_where_clause(self):
        """Test statement with graph pattern in where clause."""
        await Runner(
            """
            CREATE VIRTUAL (:WherePerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'},
                    {id: 3, name: 'Person 3'},
                    {id: 4, name: 'Person 4'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:WherePerson)-[:KNOWS]-(:WherePerson) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 3},
                    {left_id: 3, right_id: 4}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (a:WherePerson), (b:WherePerson)
            WHERE (a)-[:KNOWS]->(b)
            RETURN a.name AS name1, b.name AS name2
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 3
        assert results[0] == {"name1": "Person 1", "name2": "Person 2"}
        assert results[1] == {"name1": "Person 2", "name2": "Person 3"}
        assert results[2] == {"name1": "Person 3", "name2": "Person 4"}

        # Test negative match
        nomatch = Runner(
            """
            MATCH (a:WherePerson), (b:WherePerson)
            WHERE (a)-[:KNOWS]->(b) <> true
            RETURN a.name AS name1, b.name AS name2
            """
        )
        await nomatch.run()
        noresults = nomatch.results
        assert len(noresults) == 13
        assert noresults[0] == {"name1": "Person 1", "name2": "Person 1"}
        assert noresults[1] == {"name1": "Person 1", "name2": "Person 3"}
        assert noresults[2] == {"name1": "Person 1", "name2": "Person 4"}
        assert noresults[3] == {"name1": "Person 2", "name2": "Person 1"}
        assert noresults[4] == {"name1": "Person 2", "name2": "Person 2"}
        assert noresults[5] == {"name1": "Person 2", "name2": "Person 4"}
        assert noresults[6] == {"name1": "Person 3", "name2": "Person 1"}
        assert noresults[7] == {"name1": "Person 3", "name2": "Person 2"}
        assert noresults[8] == {"name1": "Person 3", "name2": "Person 3"}
        assert noresults[9] == {"name1": "Person 4", "name2": "Person 1"}
        assert noresults[10] == {"name1": "Person 4", "name2": "Person 2"}
        assert noresults[11] == {"name1": "Person 4", "name2": "Person 3"}
        assert noresults[12] == {"name1": "Person 4", "name2": "Person 4"}

    @pytest.mark.asyncio
    async def test_person_who_does_not_know_anyone(self):
        """Test person who does not know anyone."""
        await Runner(
            """
            CREATE VIRTUAL (:LonePerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'},
                    {id: 3, name: 'Person 3'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:LonePerson)-[:KNOWS]-(:LonePerson) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 1}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (a:LonePerson)
            WHERE NOT (a)-[:KNOWS]->(:LonePerson)
            RETURN a.name AS name
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 1
        assert results[0] == {"name": "Person 3"}

    @pytest.mark.asyncio
    async def test_manager_chain(self):
        """Test manager chain."""
        await Runner(
            """
            CREATE VIRTUAL (:ChainEmployee) AS {
                unwind [
                    {id: 1, name: 'Employee 1'},
                    {id: 2, name: 'Employee 2'},
                    {id: 3, name: 'Employee 3'},
                    {id: 4, name: 'Employee 4'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:ChainEmployee)-[:MANAGED_BY]-(:ChainEmployee) AS {
                unwind [
                    {left_id: 2, right_id: 1},
                    {left_id: 3, right_id: 2},
                    {left_id: 4, right_id: 2}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH p=(e:ChainEmployee)-[:MANAGED_BY*]->(m:ChainEmployee)
            WHERE NOT (m)-[:MANAGED_BY]->(:ChainEmployee)
            RETURN p
            """
        )
        await match.run()
        results = match.results
        # With * meaning 0+ hops, Employee 1 (CEO) also matches itself (zero-hop)
        # Employee 1→1 (zero-hop), 2→1, 3→2→1, 4→2→1 = 4 results
        assert len(results) == 4

    @pytest.mark.asyncio
    async def test_match_with_leftward_relationship_direction(self):
        """Test match with leftward relationship direction."""
        await Runner(
            """
            CREATE VIRTUAL (:DirPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'},
                    {id: 3, name: 'Person 3'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:DirPerson)-[:REPORTS_TO]-(:DirPerson) AS {
                unwind [
                    {left_id: 2, right_id: 1},
                    {left_id: 3, right_id: 1}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        # Rightward: left_id -> right_id (2->1, 3->1)
        right_match = Runner(
            """
            MATCH (a:DirPerson)-[:REPORTS_TO]->(b:DirPerson)
            RETURN a.name AS employee, b.name AS manager
            """
        )
        await right_match.run()
        right_results = right_match.results
        assert len(right_results) == 2
        assert right_results[0] == {"employee": "Person 2", "manager": "Person 1"}
        assert right_results[1] == {"employee": "Person 3", "manager": "Person 1"}

        # Leftward: right_id -> left_id (1->2, 1->3) - reverse traversal
        left_match = Runner(
            """
            MATCH (m:DirPerson)<-[:REPORTS_TO]-(e:DirPerson)
            RETURN m.name AS manager, e.name AS employee
            """
        )
        await left_match.run()
        left_results = left_match.results
        assert len(left_results) == 2
        assert left_results[0] == {"manager": "Person 1", "employee": "Person 2"}
        assert left_results[1] == {"manager": "Person 1", "employee": "Person 3"}

    @pytest.mark.asyncio
    async def test_match_with_leftward_direction_produces_same_results_as_rightward_with_swapped_data(self):
        """Test match with leftward direction produces same results as rightward with swapped data."""
        await Runner(
            """
            CREATE VIRTUAL (:DirCity) AS {
                unwind [
                    {id: 1, name: 'New York'},
                    {id: 2, name: 'Boston'},
                    {id: 3, name: 'Chicago'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:DirCity)-[:ROUTE]-(:DirCity) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 1, right_id: 3}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        # Leftward from destination: find where right_id matches, follow left_id
        match = Runner(
            """
            MATCH (dest:DirCity)<-[:ROUTE]-(origin:DirCity)
            RETURN dest.name AS destination, origin.name AS origin
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0] == {"destination": "Boston", "origin": "New York"}
        assert results[1] == {"destination": "Chicago", "origin": "New York"}

    @pytest.mark.asyncio
    async def test_match_with_leftward_variable_length_relationships(self):
        """Test match with leftward variable-length relationships."""
        await Runner(
            """
            CREATE VIRTUAL (:DirVarPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'},
                    {id: 3, name: 'Person 3'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:DirVarPerson)-[:MANAGES]-(:DirVarPerson) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 3}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        # Leftward variable-length: traverse from right_id to left_id
        match = Runner(
            """
            MATCH (a:DirVarPerson)<-[:MANAGES*]-(b:DirVarPerson)
            RETURN a.name AS name1, b.name AS name2
            """
        )
        await match.run()
        results = match.results
        # Leftward indexes on right_id. find(id) looks up right_id=id, follows left_id.
        # Person 1: zero-hop only (no right_id=1)
        # Person 2: zero-hop, then left_id=1 (1 hop)
        # Person 3: zero-hop, then left_id=2 (1 hop), then left_id=1 (2 hops)
        assert len(results) == 6
        assert results[0] == {"name1": "Person 1", "name2": "Person 1"}
        assert results[1] == {"name1": "Person 2", "name2": "Person 2"}
        assert results[2] == {"name1": "Person 2", "name2": "Person 1"}
        assert results[3] == {"name1": "Person 3", "name2": "Person 3"}
        assert results[4] == {"name1": "Person 3", "name2": "Person 2"}
        assert results[5] == {"name1": "Person 3", "name2": "Person 1"}

    @pytest.mark.asyncio
    async def test_match_with_leftward_double_graph_pattern(self):
        """Test match with leftward double graph pattern."""
        await Runner(
            """
            CREATE VIRTUAL (:DirDoublePerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'},
                    {id: 3, name: 'Person 3'},
                    {id: 4, name: 'Person 4'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:DirDoublePerson)-[:KNOWS]-(:DirDoublePerson) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 3},
                    {left_id: 3, right_id: 4}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        # Leftward chain: (c)<-[:KNOWS]-(b)<-[:KNOWS]-(a)
        match = Runner(
            """
            MATCH (c:DirDoublePerson)<-[:KNOWS]-(b:DirDoublePerson)<-[:KNOWS]-(a:DirDoublePerson)
            RETURN a.name AS name1, b.name AS name2, c.name AS name3
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0] == {"name1": "Person 1", "name2": "Person 2", "name3": "Person 3"}
        assert results[1] == {"name1": "Person 2", "name2": "Person 3", "name3": "Person 4"}

    @pytest.mark.asyncio
    async def test_match_with_constraints(self):
        await Runner(
            """
            CREATE VIRTUAL (:ConstraintEmployee) AS {
                unwind [
                    {id: 1, name: 'Employee 1'},
                    {id: 2, name: 'Employee 2'},
                    {id: 3, name: 'Employee 3'},
                    {id: 4, name: 'Employee 4'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        match = Runner(
            """
            match (e:ConstraintEmployee{name:'Employee 1'})
            return e.name as name
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 1
        assert results[0]["name"] == "Employee 1"

    @pytest.mark.asyncio
    async def test_optional_match_with_no_matching_relationship(self):
        """Test optional match with no matching relationship returns null."""
        await Runner(
            """
            CREATE VIRTUAL (:OptPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'},
                    {id: 3, name: 'Person 3'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:OptPerson)-[:KNOWS]-(:OptPerson) AS {
                unwind [
                    {left_id: 1, right_id: 2}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        # Person 3 has no KNOWS relationship, so OPTIONAL MATCH should return null for friend
        match = Runner(
            """
            MATCH (a:OptPerson)
            OPTIONAL MATCH (a)-[:KNOWS]->(b:OptPerson)
            RETURN a.name AS name, b AS friend
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 3
        assert results[0]["name"] == "Person 1"
        assert results[0]["friend"] is not None
        assert results[0]["friend"]["name"] == "Person 2"
        assert results[1]["name"] == "Person 2"
        assert results[1]["friend"] is None
        assert results[2]["name"] == "Person 3"
        assert results[2]["friend"] is None

    @pytest.mark.asyncio
    async def test_optional_match_property_access_on_null_node_returns_null(self):
        """Test that accessing a property on a null node from optional match returns null."""
        await Runner(
            """
            CREATE VIRTUAL (:OptPropPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'},
                    {id: 3, name: 'Person 3'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:OptPropPerson)-[:KNOWS]-(:OptPropPerson) AS {
                unwind [
                    {left_id: 1, right_id: 2}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        # When accessing b.name and b is null (no match), should return null
        match = Runner(
            """
            MATCH (a:OptPropPerson)
            OPTIONAL MATCH (a)-[:KNOWS]->(b:OptPropPerson)
            RETURN a.name AS name, b.name AS friend_name
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 3
        assert results[0] == {"name": "Person 1", "friend_name": "Person 2"}
        assert results[1] == {"name": "Person 2", "friend_name": None}
        assert results[2] == {"name": "Person 3", "friend_name": None}

    @pytest.mark.asyncio
    async def test_optional_match_where_all_nodes_match(self):
        """Test optional match where all nodes have matching relationships."""
        await Runner(
            """
            CREATE VIRTUAL (:OptAllPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:OptAllPerson)-[:KNOWS]-(:OptAllPerson) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 1}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        # All persons have KNOWS relationships, so no null values
        match = Runner(
            """
            MATCH (a:OptAllPerson)
            OPTIONAL MATCH (a)-[:KNOWS]->(b:OptAllPerson)
            RETURN a.name AS name, b AS friend
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0]["name"] == "Person 1"
        assert results[0]["friend"]["name"] == "Person 2"
        assert results[1]["name"] == "Person 2"
        assert results[1]["friend"]["name"] == "Person 1"

    @pytest.mark.asyncio
    async def test_optional_match_with_no_data_returns_nulls(self):
        """Test optional match with no matching data returns nulls."""
        await Runner(
            """
            CREATE VIRTUAL (:OptNullPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:OptNullPerson)-[:KNOWS]-(:OptNullPerson) AS {
                unwind [] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        # KNOWS relationship type exists but has no data
        match = Runner(
            """
            MATCH (a:OptNullPerson)
            OPTIONAL MATCH (a)-[:KNOWS]->(b:OptNullPerson)
            RETURN a.name AS name, b AS friend
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0]["name"] == "Person 1"
        assert results[0]["friend"] is None
        assert results[1]["name"] == "Person 2"
        assert results[1]["friend"] is None

    @pytest.mark.asyncio
    async def test_optional_match_with_aggregation(self):
        """Test optional match with aggregation (collect friends)."""
        await Runner(
            """
            CREATE VIRTUAL (:OptAggPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'},
                    {id: 3, name: 'Person 3'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:OptAggPerson)-[:KNOWS]-(:OptAggPerson) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 1, right_id: 3}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        # Collect friends per person; Person 2 and 3 have no friends
        match = Runner(
            """
            MATCH (a:OptAggPerson)
            OPTIONAL MATCH (a)-[:KNOWS]->(b:OptAggPerson)
            RETURN a.name AS name, collect(b) AS friends
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 3
        assert results[0]["name"] == "Person 1"
        assert len(results[0]["friends"]) == 2
        assert results[1]["name"] == "Person 2"
        assert len(results[1]["friends"]) == 0  # null is not collected
        assert results[2]["name"] == "Person 3"
        assert len(results[2]["friends"]) == 0  # null is not collected

    @pytest.mark.asyncio
    async def test_standalone_optional_match_returns_data_when_label_exists(self):
        """Test standalone optional match returns data when label exists."""
        await Runner(
            """
            CREATE VIRTUAL (:OptStandalonePerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:OptStandalonePerson)-[:KNOWS]-(:OptStandalonePerson) AS {
                unwind [
                    {left_id: 1, right_id: 2}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        # Standalone OPTIONAL MATCH with relationship where only Person 1 has a match
        match = Runner(
            """
            OPTIONAL MATCH (a:OptStandalonePerson)-[:KNOWS]->(b:OptStandalonePerson)
            RETURN a.name AS name, b.name AS friend
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 1
        assert results[0] == {"name": "Person 1", "friend": "Person 2"}

    @pytest.mark.asyncio
    async def test_optional_match_returns_full_node_when_matched(self):
        """Test optional match on existing label returns actual nodes."""
        await Runner(
            """
            CREATE VIRTUAL (:OptFullPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        # OPTIONAL MATCH on existing label returns actual nodes
        match = Runner(
            """
            OPTIONAL MATCH (n:OptFullPerson)
            RETURN n.name AS name
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0] == {"name": "Person 1"}
        assert results[1] == {"name": "Person 2"}

    @pytest.mark.asyncio
    async def test_schema_returns_nodes_and_relationships_with_sample_data(self):
        """Test schema() returns nodes and relationships with sample data."""
        await Runner(
            """
            CREATE VIRTUAL (:Animal) AS {
                UNWIND [
                    {id: 1, species: 'Cat', legs: 4},
                    {id: 2, species: 'Dog', legs: 4}
                ] AS record
                RETURN record.id AS id, record.species AS species, record.legs AS legs
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:Animal)-[:CHASES]-(:Animal) AS {
                UNWIND [
                    {left_id: 2, right_id: 1, speed: 'fast'}
                ] AS record
                RETURN record.left_id AS left_id, record.right_id AS right_id, record.speed AS speed
            }
            """
        ).run()

        runner = Runner(
            "CALL schema() YIELD kind, label, type, from_label, to_label, properties, sample RETURN kind, label, type, from_label, to_label, properties, sample"
        )
        await runner.run()
        results = runner.results

        animal = next((r for r in results if r.get("kind") == "Node" and r.get("label") == "Animal"), None)
        assert animal is not None
        assert animal["properties"] == ["species", "legs"]
        assert animal["sample"] is not None
        assert "id" not in animal["sample"]
        assert "species" in animal["sample"]
        assert "legs" in animal["sample"]

        chases = next((r for r in results if r.get("kind") == "Relationship" and r.get("type") == "CHASES"), None)
        assert chases is not None
        assert chases.get("label") is None
        assert chases["from_label"] == "Animal"
        assert chases["to_label"] == "Animal"
        assert chases["properties"] == ["speed"]
        assert chases["sample"] is not None
        assert "left_id" not in chases["sample"]
        assert "right_id" not in chases["sample"]
        assert "speed" in chases["sample"]

    @pytest.mark.asyncio
    async def test_reserved_keywords_as_identifiers(self):
        """Test reserved keywords as identifiers."""
        runner = Runner("""
            WITH 1 AS return
            RETURN return
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0]["return"] == 1

    @pytest.mark.asyncio
    async def test_reserved_keywords_as_parts_of_identifiers(self):
        """Test reserved keywords as parts of identifiers."""
        runner = Runner("""
            unwind [
                {from: "Alice", to: "Bob", organizer: "Charlie"},
                {from: "Bob", to: "Charlie", organizer: "Alice"},
                {from: "Charlie", to: "Alice", organizer: "Bob"}
            ] as data
            return data.from as from, data.to as to, data.organizer as organizer
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"from": "Alice", "to": "Bob", "organizer": "Charlie"}
        assert results[1] == {"from": "Bob", "to": "Charlie", "organizer": "Alice"}
        assert results[2] == {"from": "Charlie", "to": "Alice", "organizer": "Bob"}

    @pytest.mark.asyncio
    async def test_reserved_keywords_as_relationship_types_and_labels(self):
        """Test reserved keywords as relationship types and labels."""
        await Runner("""
            CREATE VIRTUAL (:Return) AS {
                unwind [
                    {id: 1, name: 'Node 1'},
                    {id: 2, name: 'Node 2'}
                ] as record
                RETURN record.id as id, record.name as name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Return)-[:With]-(:Return) AS {
                unwind [
                    {left_id: 1, right_id: 2}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        runner = Runner("""
            MATCH (a:Return)-[:With]->(b:Return)
            RETURN a.name AS name1, b.name AS name2
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"name1": "Node 1", "name2": "Node 2"}

    @pytest.mark.asyncio
    async def test_structural_keywords_as_aliases_and_references(self):
        runner = Runner("""
            WITH 1 AS case, 2 AS when, 3 AS then, 4 AS else, 5 AS end, 6 AS null
            RETURN case, when, then, else, end, null
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"case": 1, "when": 2, "then": 3, "else": 4, "end": 5, "null": 6}

    @pytest.mark.asyncio
    async def test_predicate_variables_can_use_keywords(self):
        runner = Runner("""
            RETURN all(from IN [1, 2, 3] WHERE from > 0) AS all_positive,
                   any(where IN [0, 1, 2] WHERE where > 1) AS any_gt_one
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"all_positive": True, "any_gt_one": True}

    @pytest.mark.asyncio
    async def test_match_with_node_reference_passed_through_with(self):
        """Test that node variables passed through WITH can be re-referenced in subsequent MATCH."""
        await Runner("""
            CREATE VIRTUAL (:WithRefUser) AS {
                UNWIND [
                    {id: 1, name: 'Alice', mail: 'alice@test.com', jobTitle: 'CEO'},
                    {id: 2, name: 'Bob', mail: 'bob@test.com', jobTitle: 'VP'},
                    {id: 3, name: 'Carol', mail: 'carol@test.com', jobTitle: 'VP'},
                    {id: 4, name: 'Dave', mail: 'dave@test.com', jobTitle: 'Engineer'}
                ] AS record
                RETURN record.id AS id, record.name AS name, record.mail AS mail, record.jobTitle AS jobTitle
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:WithRefUser)-[:MANAGES]-(:WithRefUser) AS {
                UNWIND [
                    {left_id: 1, right_id: 2},
                    {left_id: 1, right_id: 3},
                    {left_id: 2, right_id: 4}
                ] AS record
                RETURN record.left_id AS left_id, record.right_id AS right_id
            }
        """).run()
        runner = Runner("""
            MATCH (ceo:WithRefUser)-[:MANAGES]->(dr1:WithRefUser)
            WHERE ceo.jobTitle = 'CEO'
            WITH ceo, dr1
            MATCH (ceo)-[:MANAGES]->(dr2:WithRefUser)
            WHERE dr1.mail <> dr2.mail
            RETURN ceo.name AS ceo, dr1.name AS dr1, dr2.name AS dr2
        """)
        await runner.run()
        results = runner.results
        # CEO (Alice) manages Bob and Carol. All distinct pairs:
        # (Alice, Bob, Carol) and (Alice, Carol, Bob)
        assert len(results) == 2
        assert results[0] == {"ceo": "Alice", "dr1": "Bob", "dr2": "Carol"}
        assert results[1] == {"ceo": "Alice", "dr1": "Carol", "dr2": "Bob"}

    async def test_match_with_node_reference_reuse_with_label(self):
        """Test that reusing a node variable with a label creates a NodeReference, not a new node."""
        await Runner("""
            CREATE VIRTUAL (:RefLabelUser) AS {
                UNWIND [
                    {id: 1, name: 'Alice', jobTitle: 'CEO'},
                    {id: 2, name: 'Bob', jobTitle: 'VP'},
                    {id: 3, name: 'Carol', jobTitle: 'VP'},
                    {id: 4, name: 'Dave', jobTitle: 'Engineer'}
                ] AS record
                RETURN record.id AS id, record.name AS name, record.jobTitle AS jobTitle
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:RefLabelUser)-[:MANAGES]-(:RefLabelUser) AS {
                UNWIND [
                    {left_id: 1, right_id: 2},
                    {left_id: 1, right_id: 3},
                    {left_id: 2, right_id: 4}
                ] AS record
                RETURN record.left_id AS left_id, record.right_id AS right_id
            }
        """).run()
        # Uses (ceo:RefLabelUser) with label in both MATCH clauses.
        # Previously this would create a new node instead of a NodeReference.
        runner = Runner("""
            MATCH (ceo:RefLabelUser)-[:MANAGES]->(dr1:RefLabelUser)
            WHERE ceo.jobTitle = 'CEO'
            WITH ceo, dr1
            MATCH (ceo:RefLabelUser)-[:MANAGES]->(dr2:RefLabelUser)
            WHERE dr1.name <> dr2.name
            RETURN ceo.name AS ceo, dr1.name AS dr1, dr2.name AS dr2
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"ceo": "Alice", "dr1": "Bob", "dr2": "Carol"}
        assert results[1] == {"ceo": "Alice", "dr1": "Carol", "dr2": "Bob"}

    @pytest.mark.asyncio
    async def test_where_with_is_null(self):
        """Test WHERE with IS NULL."""
        runner = Runner("""
            unwind [{name: 'Alice', age: 30}, {name: 'Bob', age: null}] as person
            with person.name as name, person.age as age
            where age IS NULL
            return name
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"name": "Bob"}

    @pytest.mark.asyncio
    async def test_where_with_is_not_null(self):
        """Test WHERE with IS NOT NULL."""
        runner = Runner("""
            unwind [{name: 'Alice', age: 30}, {name: 'Bob', age: null}] as person
            with person.name as name, person.age as age
            where age IS NOT NULL
            return name, age
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"name": "Alice", "age": 30}

    @pytest.mark.asyncio
    async def test_where_with_is_not_null_filters_multiple_results(self):
        """Test WHERE with IS NOT NULL filters multiple results."""
        runner = Runner("""
            unwind [{name: 'Alice', age: 30}, {name: 'Bob', age: null}, {name: 'Carol', age: 25}] as person
            with person.name as name, person.age as age
            where age IS NOT NULL
            return name, age
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"name": "Alice", "age": 30}
        assert results[1] == {"name": "Carol", "age": 25}

    @pytest.mark.asyncio
    async def test_where_with_in_list_check(self):
        """Test WHERE with IN list check."""
        runner = Runner("""
            unwind range(1, 10) as n
            with n
            where n IN [2, 4, 6, 8]
            return n
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 4
        assert [r["n"] for r in results] == [2, 4, 6, 8]

    @pytest.mark.asyncio
    async def test_where_with_not_in_list_check(self):
        """Test WHERE with NOT IN list check."""
        runner = Runner("""
            unwind range(1, 5) as n
            with n
            where n NOT IN [2, 4]
            return n
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert [r["n"] for r in results] == [1, 3, 5]

    @pytest.mark.asyncio
    async def test_where_with_in_string_list(self):
        """Test WHERE with IN string list."""
        runner = Runner("""
            unwind ['apple', 'banana', 'cherry', 'date'] as fruit
            with fruit
            where fruit IN ['banana', 'date']
            return fruit
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert [r["fruit"] for r in results] == ["banana", "date"]

    @pytest.mark.asyncio
    async def test_where_with_in_combined_with_and(self):
        """Test WHERE with IN combined with AND."""
        runner = Runner("""
            unwind range(1, 20) as n
            with n
            where n IN [1, 5, 10, 15, 20] AND n > 5
            return n
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert [r["n"] for r in results] == [10, 15, 20]

    @pytest.mark.asyncio
    async def test_where_with_and_before_in(self):
        """Test WHERE with AND before IN (IN on right side of AND)."""
        runner = Runner("""
            unwind ['expert', 'intermediate', 'beginner'] as proficiency
            with proficiency where 1=1 and proficiency in ['expert']
            return proficiency
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"proficiency": "expert"}

    @pytest.mark.asyncio
    async def test_where_with_and_before_not_in(self):
        """Test WHERE with AND before NOT IN."""
        runner = Runner("""
            unwind ['expert', 'intermediate', 'beginner'] as proficiency
            with proficiency where 1=1 and proficiency not in ['expert']
            return proficiency
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert [r["proficiency"] for r in results] == ["intermediate", "beginner"]

    @pytest.mark.asyncio
    async def test_where_with_or_before_in(self):
        """Test WHERE with OR before IN."""
        runner = Runner("""
            unwind range(1, 10) as n
            with n where 1=0 or n in [3, 7]
            return n
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert [r["n"] for r in results] == [3, 7]

    @pytest.mark.asyncio
    async def test_in_as_return_expression_with_and_in_where(self):
        """Test IN as return expression with AND in WHERE."""
        runner = Runner("""
            unwind ['expert', 'intermediate', 'beginner'] as proficiency
            with proficiency where 1=1 and proficiency in ['expert']
            return proficiency, proficiency in ['expert'] as isExpert
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"proficiency": "expert", "isExpert": 1}

    @pytest.mark.asyncio
    async def test_where_with_contains(self):
        """Test WHERE with CONTAINS."""
        runner = Runner("""
            unwind ['apple', 'banana', 'grape', 'pineapple'] as fruit
            with fruit
            where fruit CONTAINS 'apple'
            return fruit
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert [r["fruit"] for r in results] == ["apple", "pineapple"]

    @pytest.mark.asyncio
    async def test_where_with_not_contains(self):
        """Test WHERE with NOT CONTAINS."""
        runner = Runner("""
            unwind ['apple', 'banana', 'grape', 'pineapple'] as fruit
            with fruit
            where fruit NOT CONTAINS 'apple'
            return fruit
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert [r["fruit"] for r in results] == ["banana", "grape"]

    @pytest.mark.asyncio
    async def test_where_with_starts_with(self):
        """Test WHERE with STARTS WITH."""
        runner = Runner("""
            unwind ['apple', 'apricot', 'banana', 'avocado'] as fruit
            with fruit
            where fruit STARTS WITH 'ap'
            return fruit
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert [r["fruit"] for r in results] == ["apple", "apricot"]

    @pytest.mark.asyncio
    async def test_where_with_not_starts_with(self):
        """Test WHERE with NOT STARTS WITH."""
        runner = Runner("""
            unwind ['apple', 'apricot', 'banana', 'avocado'] as fruit
            with fruit
            where fruit NOT STARTS WITH 'ap'
            return fruit
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert [r["fruit"] for r in results] == ["banana", "avocado"]

    @pytest.mark.asyncio
    async def test_where_with_ends_with(self):
        """Test WHERE with ENDS WITH."""
        runner = Runner("""
            unwind ['apple', 'pineapple', 'banana', 'grape'] as fruit
            with fruit
            where fruit ENDS WITH 'ple'
            return fruit
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert [r["fruit"] for r in results] == ["apple", "pineapple"]

    @pytest.mark.asyncio
    async def test_where_with_not_ends_with(self):
        """Test WHERE with NOT ENDS WITH."""
        runner = Runner("""
            unwind ['apple', 'pineapple', 'banana', 'grape'] as fruit
            with fruit
            where fruit NOT ENDS WITH 'ple'
            return fruit
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert [r["fruit"] for r in results] == ["banana", "grape"]

    @pytest.mark.asyncio
    async def test_where_with_contains_combined_with_and(self):
        """Test WHERE with CONTAINS combined with AND."""
        runner = Runner("""
            unwind ['apple', 'pineapple', 'applesauce', 'banana'] as fruit
            with fruit
            where fruit CONTAINS 'apple' AND fruit STARTS WITH 'pine'
            return fruit
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0]["fruit"] == "pineapple"

    @pytest.mark.asyncio
    async def test_string_operators_with_null_propagation(self):
        """Test CONTAINS with null values filters them out instead of erroring."""
        runner = Runner("""
            unwind ['apple', null, 'banana', null, 'pineapple'] as fruit
            with fruit
            where fruit CONTAINS 'apple'
            return fruit
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert [r["fruit"] for r in results] == ["apple", "pineapple"]

    @pytest.mark.asyncio
    async def test_starts_with_with_null_propagation(self):
        """Test STARTS WITH with null values filters them out instead of erroring."""
        runner = Runner("""
            unwind ['apple', null, 'banana'] as fruit
            with fruit
            where fruit STARTS WITH 'app'
            return fruit
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0]["fruit"] == "apple"

    @pytest.mark.asyncio
    async def test_ends_with_with_null_propagation(self):
        """Test ENDS WITH with null values filters them out instead of erroring."""
        runner = Runner("""
            unwind ['apple', null, 'banana'] as fruit
            with fruit
            where fruit ENDS WITH 'ple'
            return fruit
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0]["fruit"] == "apple"

    @pytest.mark.asyncio
    async def test_tolower_with_contains_on_null_values(self):
        """Test toLower with CONTAINS on null values."""
        runner = Runner("""
            unwind ['Apple', null, 'PINEAPPLE', 'banana'] as fruit
            with fruit
            where toLower(fruit) CONTAINS 'apple'
            return fruit
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert [r["fruit"] for r in results] == ["Apple", "PINEAPPLE"]

    @pytest.mark.asyncio
    async def test_collected_nodes_and_re_matching(self):
        """Test that collected nodes can be unwound and used as node references in subsequent MATCH."""
        await Runner("""
            CREATE VIRTUAL (:Person) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'},
                    {id: 3, name: 'Person 3'},
                    {id: 4, name: 'Person 4'}
                ] as record
                RETURN record.id as id, record.name as name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 3},
                    {left_id: 3, right_id: 4}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        runner = Runner("""
            MATCH (a:Person)-[:KNOWS*0..3]->(b:Person)
            WITH collect(a) AS persons, b
            UNWIND persons AS p
            match (p)-[:KNOWS]->(:Person)
            return p.name AS name
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 9
        names = [r["name"] for r in results]
        assert "Person 1" in names
        assert "Person 2" in names
        assert "Person 3" in names

    # ============================================================
    # Add operator tests
    # ============================================================

    @pytest.mark.asyncio
    async def test_collected_patterns_and_unwind(self):
        """Test collecting graph patterns and unwinding them."""
        await Runner("""
            CREATE VIRTUAL (:Person) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'},
                    {id: 3, name: 'Person 3'},
                    {id: 4, name: 'Person 4'}
                ] as record
                RETURN record.id as id, record.name as name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 3},
                    {left_id: 3, right_id: 4}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        runner = Runner("""
            MATCH p=(a:Person)-[:KNOWS*0..3]->(b:Person)
            WITH collect(p) AS patterns
            UNWIND patterns AS pattern
            RETURN pattern
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 10
        # Index 0: Person 1 zero-hop - pattern = [node1] (single node)
        assert len(results[0]["pattern"]) == 1
        assert results[0]["pattern"][0]["id"] == 1
        # Index 1: Person 1 -> Person 2 (1-hop)
        assert len(results[1]["pattern"]) == 3
        # Index 2: Person 1 -> Person 2 -> Person 3 (2-hop)
        assert len(results[2]["pattern"]) == 5
        # Index 3: Person 1 -> Person 2 -> Person 3 -> Person 4 (3-hop)
        assert len(results[3]["pattern"]) == 7
        # Index 4: Person 2 zero-hop
        assert len(results[4]["pattern"]) == 1
        assert results[4]["pattern"][0]["id"] == 2
        # Index 5: Person 2 -> Person 3 (1-hop)
        assert len(results[5]["pattern"]) == 3
        # Index 6: Person 2 -> Person 3 -> Person 4 (2-hop)
        assert len(results[6]["pattern"]) == 5
        # Index 7: Person 3 zero-hop
        assert len(results[7]["pattern"]) == 1
        assert results[7]["pattern"][0]["id"] == 3
        # Index 8: Person 3 -> Person 4 (1-hop)
        assert len(results[8]["pattern"]) == 3
        # Index 9: Person 4 zero-hop
        assert len(results[9]["pattern"]) == 1
        assert results[9]["pattern"][0]["id"] == 4

    @pytest.mark.asyncio
    async def test_add_two_integers(self):
        """Test add two integers."""
        runner = Runner("return 1 + 2 as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": 3}

    @pytest.mark.asyncio
    async def test_add_negative_number(self):
        """Test add with a negative number."""
        runner = Runner("return -3 + 7 as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": 4}

    @pytest.mark.asyncio
    async def test_add_to_negative_result(self):
        """Test add to negative result."""
        runner = Runner("return 0 - 10 + 4 as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": -6}

    @pytest.mark.asyncio
    async def test_negative_literal_after_operator(self):
        """Test a negative literal directly after an operator."""
        runner = Runner("return 3 * -1 as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": -3}

    @pytest.mark.asyncio
    async def test_negative_literal_as_first_function_argument(self):
        """Test a negative literal as the first function argument."""
        runner = Runner("return round(-1.25, 1) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": -1.3}

    @pytest.mark.asyncio
    async def test_negative_literal_after_comparison_operator(self):
        """Test a negative literal directly after a comparison operator."""
        runner = Runner("unwind [-5, 3] as x return x where x < -1")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"x": -5}

    @pytest.mark.asyncio
    async def test_negative_literal_in_list_literal(self):
        """Test a negative literal inside a list literal."""
        runner = Runner("return [-1, 2] as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": [-1, 2]}

    @pytest.mark.asyncio
    async def test_negative_literal_in_parentheses(self):
        """Test a negative literal inside parentheses."""
        runner = Runner("return (-1) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": -1}

    @pytest.mark.asyncio
    async def test_subtraction_after_parenthesised_expression(self):
        """Test subtraction directly after a parenthesised expression."""
        runner = Runner("return (5 + 5) - 1 as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": 9}

    @pytest.mark.asyncio
    async def test_unary_minus_on_variable(self):
        """Test unary minus applied to a variable."""
        runner = Runner("unwind [5] as x return -x as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": -5}

    @pytest.mark.asyncio
    async def test_unary_minus_on_aggregate(self):
        """Test unary minus applied to an aggregate."""
        runner = Runner("unwind [1, 2, 3] as x return -count(x) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": -3}

    @pytest.mark.asyncio
    async def test_unary_minus_on_property_access(self):
        """Test unary minus applied to a property access."""
        runner = Runner("unwind [{a: 4}] as row return -row.a as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": -4}

    @pytest.mark.asyncio
    async def test_unary_minus_on_parenthesised_expression(self):
        """Test unary minus applied to a parenthesised expression."""
        runner = Runner("return -(2 + 3) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": -5}

    @pytest.mark.asyncio
    async def test_unary_minus_binds_to_single_operand(self):
        """Test unary minus binds only to the next operand."""
        runner = Runner("unwind [5] as x return -x + 5 as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": 0}

    @pytest.mark.asyncio
    async def test_unary_minus_after_operator(self):
        """Test unary minus directly after a binary operator."""
        runner = Runner("unwind [5] as x return 3 * -x as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": -15}

    @pytest.mark.asyncio
    async def test_unary_minus_on_null_returns_null(self):
        """Test unary minus on null returns null."""
        runner = Runner("unwind [null] as x return -x as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_subtraction_of_variable_is_not_unary(self):
        """Test a minus between operands stays subtraction."""
        runner = Runner("unwind [5] as x return 10-x as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": 5}

    @pytest.mark.asyncio
    async def test_add_zero(self):
        """Test add zero."""
        runner = Runner("return 42 + 0 as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": 42}

    @pytest.mark.asyncio
    async def test_add_floating_point_numbers(self):
        """Test add floating point numbers."""
        runner = Runner("return 1.5 + 2.3 as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0]["result"] == pytest.approx(3.8)

    @pytest.mark.asyncio
    async def test_add_integer_and_float(self):
        """Test add integer and float."""
        runner = Runner("return 1 + 0.5 as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0]["result"] == pytest.approx(1.5)

    @pytest.mark.asyncio
    async def test_add_strings(self):
        """Test add strings."""
        runner = Runner('return "hello" + " world" as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": "hello world"}

    @pytest.mark.asyncio
    async def test_add_empty_strings(self):
        """Test add empty strings."""
        runner = Runner('return "" + "" as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": ""}

    @pytest.mark.asyncio
    async def test_add_string_and_empty_string(self):
        """Test add string and empty string."""
        runner = Runner('return "hello" + "" as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": "hello"}

    @pytest.mark.asyncio
    async def test_add_two_lists(self):
        """Test add two lists."""
        runner = Runner("return [1, 2] + [3, 4] as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": [1, 2, 3, 4]}

    @pytest.mark.asyncio
    async def test_add_empty_list_to_list(self):
        """Test add empty list to list."""
        runner = Runner("return [1, 2, 3] + [] as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": [1, 2, 3]}

    @pytest.mark.asyncio
    async def test_add_two_empty_lists(self):
        """Test add two empty lists."""
        runner = Runner("return [] + [] as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": []}

    @pytest.mark.asyncio
    async def test_add_lists_with_mixed_types(self):
        """Test add lists with mixed types."""
        runner = Runner('return [1, "a"] + [2, "b"] as result')
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": [1, "a", 2, "b"]}

    @pytest.mark.asyncio
    async def test_add_chained_three_numbers(self):
        """Test add chained three numbers."""
        runner = Runner("return 1 + 2 + 3 as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": 6}

    @pytest.mark.asyncio
    async def test_add_chained_multiple_numbers(self):
        """Test add chained multiple numbers."""
        runner = Runner("return 10 + 20 + 30 + 40 as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": 100}

    @pytest.mark.asyncio
    async def test_add_large_numbers(self):
        """Test add large numbers."""
        runner = Runner("return 1000000 + 2000000 as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": 3000000}

    @pytest.mark.asyncio
    async def test_add_with_unwind(self):
        """Test add with unwind."""
        runner = Runner("unwind [1, 2, 3] as x return x + 10 as result")
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"result": 11}
        assert results[1] == {"result": 12}
        assert results[2] == {"result": 13}

    @pytest.mark.asyncio
    async def test_add_with_multiple_return_expressions(self):
        """Test add with multiple return expressions."""
        runner = Runner("return 1 + 2 as sum1, 3 + 4 as sum2, 5 + 6 as sum3")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"sum1": 3, "sum2": 7, "sum3": 11}

    @pytest.mark.asyncio
    async def test_add_mixed_with_other_operators(self):
        """Test add mixed with other operators (precedence)."""
        runner = Runner("return 2 + 3 * 4 as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": 14}

    @pytest.mark.asyncio
    async def test_add_with_parentheses(self):
        """Test add with parentheses."""
        runner = Runner("return (2 + 3) * 4 as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": 20}

    @pytest.mark.asyncio
    async def test_add_nested_lists(self):
        """Test add nested lists."""
        runner = Runner("return [[1, 2]] + [[3, 4]] as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": [[1, 2], [3, 4]]}

    @pytest.mark.asyncio
    async def test_add_with_with_clause(self):
        """Test add with with clause."""
        runner = Runner("with 5 as a, 10 as b return a + b as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": 15}

    # ============================================================
    # UNION and UNION ALL tests
    # ============================================================

    @pytest.mark.asyncio
    async def test_union_with_simple_values(self):
        """Test UNION with simple values."""
        runner = Runner("WITH 1 AS x RETURN x UNION WITH 2 AS x RETURN x")
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results == [{"x": 1}, {"x": 2}]

    @pytest.mark.asyncio
    async def test_union_removes_duplicates(self):
        """Test UNION removes duplicates."""
        runner = Runner("WITH 1 AS x RETURN x UNION WITH 1 AS x RETURN x")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results == [{"x": 1}]

    @pytest.mark.asyncio
    async def test_union_all_keeps_duplicates(self):
        """Test UNION ALL keeps duplicates."""
        runner = Runner("WITH 1 AS x RETURN x UNION ALL WITH 1 AS x RETURN x")
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results == [{"x": 1}, {"x": 1}]

    @pytest.mark.asyncio
    async def test_union_with_multiple_columns(self):
        """Test UNION with multiple columns."""
        runner = Runner(
            "WITH 1 AS a, 'hello' AS b RETURN a, b UNION WITH 2 AS a, 'world' AS b RETURN a, b"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results == [
            {"a": 1, "b": "hello"},
            {"a": 2, "b": "world"},
        ]

    @pytest.mark.asyncio
    async def test_union_all_with_multiple_columns(self):
        """Test chained UNION ALL with three branches."""
        runner = Runner(
            "WITH 1 AS a RETURN a UNION ALL WITH 2 AS a RETURN a UNION ALL WITH 3 AS a RETURN a"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results == [{"a": 1}, {"a": 2}, {"a": 3}]

    @pytest.mark.asyncio
    async def test_chained_union_removes_duplicates_across_all_branches(self):
        """Test chained UNION removes duplicates across all branches."""
        runner = Runner(
            "WITH 1 AS x RETURN x UNION WITH 2 AS x RETURN x UNION WITH 1 AS x RETURN x"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results == [{"x": 1}, {"x": 2}]

    @pytest.mark.asyncio
    async def test_union_with_unwind(self):
        """Test UNION with UNWIND."""
        runner = Runner(
            "UNWIND [1, 2] AS x RETURN x UNION UNWIND [3, 4] AS x RETURN x"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 4
        assert results == [{"x": 1}, {"x": 2}, {"x": 3}, {"x": 4}]

    @pytest.mark.asyncio
    async def test_union_with_mismatched_columns_throws_error(self):
        """Test UNION with mismatched columns throws error."""
        runner = Runner("WITH 1 AS x RETURN x UNION WITH 2 AS y RETURN y")
        with pytest.raises(ValueError, match="All sub queries in a UNION must have the same return column names"):
            await runner.run()

    @pytest.mark.asyncio
    async def test_union_with_empty_left_side(self):
        """Test UNION with empty left side."""
        runner = Runner(
            "UNWIND [] AS x RETURN x UNION WITH 1 AS x RETURN x"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results == [{"x": 1}]

    @pytest.mark.asyncio
    async def test_union_with_empty_right_side(self):
        """Test UNION with empty right side."""
        runner = Runner(
            "WITH 1 AS x RETURN x UNION UNWIND [] AS x RETURN x"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results == [{"x": 1}]

    @pytest.mark.asyncio
    async def test_language_name_hits_query_with_virtual_graph(self):
        """Test full language-name-hits query with virtual graph.

        Reproduces the original bug: collect(distinct ...) on MATCH results,
        then sum(lang IN langs | ...) in a WITH clause, was throwing
        "Invalid array for sum function" because collect() returned null
        instead of [] when no rows entered aggregation.
        """
        # Create Language nodes
        await Runner(
            """
            CREATE VIRTUAL (:Language) AS {
                UNWIND [
                    {id: 1, name: 'Python'},
                    {id: 2, name: 'JavaScript'},
                    {id: 3, name: 'TypeScript'}
                ] AS record
                RETURN record.id AS id, record.name AS name
            }
            """
        ).run()

        # Create Chat nodes with messages
        await Runner(
            """
            CREATE VIRTUAL (:Chat) AS {
                UNWIND [
                    {id: 1, name: 'Dev Discussion', messages: [
                        {From: 'Alice', SentDateTime: '2025-01-01T10:00:00', Content: 'I love Python and JavaScript'},
                        {From: 'Bob', SentDateTime: '2025-01-01T10:05:00', Content: 'What languages do you prefer?'}
                    ]},
                    {id: 2, name: 'General', messages: [
                        {From: 'Charlie', SentDateTime: '2025-01-02T09:00:00', Content: 'The weather is nice today'},
                        {From: 'Alice', SentDateTime: '2025-01-02T09:05:00', Content: 'TypeScript is great for language tooling'}
                    ]}
                ] AS record
                RETURN record.id AS id, record.name AS name, record.messages AS messages
            }
            """
        ).run()

        # Create User nodes
        await Runner(
            """
            CREATE VIRTUAL (:User) AS {
                UNWIND [
                    {id: 1, displayName: 'Alice'},
                    {id: 2, displayName: 'Bob'},
                    {id: 3, displayName: 'Charlie'}
                ] AS record
                RETURN record.id AS id, record.displayName AS displayName
            }
            """
        ).run()

        # Create PARTICIPATES_IN relationships
        await Runner(
            """
            CREATE VIRTUAL (:User)-[:PARTICIPATES_IN]-(:Chat) AS {
                UNWIND [
                    {left_id: 1, right_id: 1},
                    {left_id: 2, right_id: 1},
                    {left_id: 3, right_id: 2},
                    {left_id: 1, right_id: 2}
                ] AS record
                RETURN record.left_id AS left_id, record.right_id AS right_id
            }
            """
        ).run()

        # Run the original query (using 'sender' alias since 'from' is a reserved keyword)
        runner = Runner(
            """
            MATCH (l:Language)
            WITH collect(distinct l.name) AS langs
            MATCH (c:Chat)
            UNWIND c.messages AS msg
            WITH c, msg, langs,
                 sum(lang IN langs | 1 where toLower(msg.Content) CONTAINS toLower(lang)) AS langNameHits
            WHERE toLower(msg.Content) CONTAINS "language"
               OR toLower(msg.Content) CONTAINS "languages"
               OR langNameHits > 0
            OPTIONAL MATCH (u:User)-[:PARTICIPATES_IN]->(c)
            RETURN
              c.name AS chat,
              collect(distinct u.displayName) AS participants,
              msg.From AS sender,
              msg.SentDateTime AS sentDateTime,
              msg.Content AS message
            """
        )
        await runner.run()
        results = runner.results

        # Messages that mention a language name or the word "language(s)":
        # 1. "I love Python and JavaScript" - langNameHits=2
        # 2. "What languages do you prefer?" - contains "languages"
        # 3. "TypeScript is great for language tooling" - langNameHits=1, also "language"
        assert len(results) == 3
        assert results[0]["chat"] == "Dev Discussion"
        assert results[0]["message"] == "I love Python and JavaScript"
        assert results[0]["sender"] == "Alice"
        assert results[1]["chat"] == "Dev Discussion"
        assert results[1]["message"] == "What languages do you prefer?"
        assert results[1]["sender"] == "Bob"
        assert results[2]["chat"] == "General"
        assert results[2]["message"] == "TypeScript is great for language tooling"
        assert results[2]["sender"] == "Alice"

    @pytest.mark.asyncio
    async def test_sum_with_empty_collected_array(self):
        """Reproduces the original bug: collect on empty input should yield []
        and sum over that empty array should return 0, not throw."""
        runner = Runner(
            """
            UNWIND [] AS lang
            WITH collect(distinct lang) AS langs
            UNWIND ['hello', 'world'] AS msg
            WITH msg, langs, sum(l IN langs | 1 where toLower(msg) CONTAINS toLower(l)) AS hits
            RETURN msg, hits
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"msg": "hello", "hits": 0}
        assert results[1] == {"msg": "world", "hits": 0}

    @pytest.mark.asyncio
    async def test_sum_where_all_elements_filtered_returns_0(self):
        """Test sum returns 0 when where clause filters everything."""
        runner = Runner("RETURN sum(n in [1, 2, 3] | n where n > 100) as sum")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"sum": 0}

    @pytest.mark.asyncio
    async def test_sum_over_empty_array_returns_0(self):
        """Test sum over empty array returns 0."""
        runner = Runner("WITH [] AS arr RETURN sum(n in arr | n) as sum")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"sum": 0}

    @pytest.mark.asyncio
    async def test_relationship_properties_can_be_accessed_directly_via_dot_notation(self):
        """Test relationship properties can be accessed directly via dot notation."""
        await Runner(
            """
            CREATE VIRTUAL (:RCity) AS {
                unwind [
                    {id: 1, name: 'NYC'},
                    {id: 2, name: 'LA'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:RCity)-[:RFLIGHT]-(:RCity) AS {
                unwind [
                    {left_id: 1, right_id: 2, airline: 'Delta', duration: 5}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id, record.airline as airline, record.duration as duration
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (a:RCity)-[r:RFLIGHT]->(b:RCity)
            RETURN a.name AS from, b.name AS to, r.airline AS airline, r.duration AS duration
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 1
        assert results[0] == {"from": "NYC", "to": "LA", "airline": "Delta", "duration": 5}

    @pytest.mark.asyncio
    async def test_match_with_ored_relationship_types(self):
        """Test matching with ORed relationship types."""
        await Runner("""
            CREATE VIRTUAL (:OredRelPerson) AS {
                unwind [
                    {id: 1, name: 'Alice'},
                    {id: 2, name: 'Bob'},
                    {id: 3, name: 'Charlie'}
                ] as record
                RETURN record.id as id, record.name as name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:OredRelPerson)-[:OR_KNOWS]-(:OredRelPerson) AS {
                unwind [{left_id: 1, right_id: 2}] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:OredRelPerson)-[:OR_FOLLOWS]-(:OredRelPerson) AS {
                unwind [{left_id: 2, right_id: 3}] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        runner = Runner("""
            MATCH (a:OredRelPerson)-[:OR_KNOWS|OR_FOLLOWS]->(b:OredRelPerson)
            RETURN a.name AS name1, b.name AS name2
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"name1": "Alice", "name2": "Bob"}
        assert results[1] == {"name1": "Bob", "name2": "Charlie"}

    @pytest.mark.asyncio
    async def test_match_with_ored_relationship_types_with_optional_colon_syntax(self):
        """Test ORed relationship types with optional colon syntax."""
        await Runner("""
            CREATE VIRTUAL (:OredRelAnimal) AS {
                unwind [
                    {id: 1, name: 'Cat'},
                    {id: 2, name: 'Dog'},
                    {id: 3, name: 'Fish'}
                ] as record
                RETURN record.id as id, record.name as name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:OredRelAnimal)-[:OR_CHASES]-(:OredRelAnimal) AS {
                unwind [{left_id: 1, right_id: 2}] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:OredRelAnimal)-[:OR_EATS]-(:OredRelAnimal) AS {
                unwind [{left_id: 1, right_id: 3}] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        runner = Runner("""
            MATCH (a:OredRelAnimal)-[:OR_CHASES|:OR_EATS]->(b:OredRelAnimal)
            RETURN a.name AS name1, b.name AS name2
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"name1": "Cat", "name2": "Dog"}
        assert results[1] == {"name1": "Cat", "name2": "Fish"}

    @pytest.mark.asyncio
    async def test_match_with_ored_relationship_types_returns_correct_type_in_relationship_variable(self):
        """Test that ORed relationship types return correct type in relationship variable."""
        await Runner("""
            CREATE VIRTUAL (:OredRelCity) AS {
                unwind [
                    {id: 1, name: 'NYC'},
                    {id: 2, name: 'LA'},
                    {id: 3, name: 'Chicago'}
                ] as record
                RETURN record.id as id, record.name as name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:OredRelCity)-[:OR_FLIGHT]-(:OredRelCity) AS {
                unwind [{left_id: 1, right_id: 2, airline: 'Delta'}] as record
                RETURN record.left_id as left_id, record.right_id as right_id, record.airline as airline
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:OredRelCity)-[:OR_TRAIN]-(:OredRelCity) AS {
                unwind [{left_id: 1, right_id: 3, line: 'Amtrak'}] as record
                RETURN record.left_id as left_id, record.right_id as right_id, record.line as line
            }
        """).run()
        runner = Runner("""
            MATCH (a:OredRelCity)-[r:OR_FLIGHT|OR_TRAIN]->(b:OredRelCity)
            RETURN a.name AS from, b.name AS to, r.type AS rtype
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0]["rtype"] == "OR_FLIGHT"
        assert results[1]["rtype"] == "OR_TRAIN"

    @pytest.mark.asyncio
    async def test_unlabeled_node_match_returns_all_nodes(self):
        """MATCH (n) RETURN n returns nodes from all registered labels."""
        await Runner("""
            CREATE VIRTUAL (:Fruit) AS {
                UNWIND [
                    {id: 1, name: 'Apple'},
                    {id: 2, name: 'Banana'}
                ] AS record
                RETURN record.id AS id, record.name AS name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Color) AS {
                UNWIND [
                    {id: 3, name: 'Red'},
                    {id: 4, name: 'Blue'}
                ] AS record
                RETURN record.id AS id, record.name AS name
            }
        """).run()
        runner = Runner("MATCH (n) RETURN n ORDER BY n.id")
        await runner.run()
        results = runner.results
        assert len(results) >= 4
        names = [r["n"].get("name") for r in results]
        assert "Apple" in names
        assert "Banana" in names
        assert "Red" in names
        assert "Blue" in names

    @pytest.mark.asyncio
    async def test_unlabeled_node_match_with_property_filter(self):
        """MATCH (n {prop: val}) filters across all labels by property."""
        runner = Runner("MATCH (n {name: 'Apple'}) RETURN n.name AS name")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0]["name"] == "Apple"

    @pytest.mark.asyncio
    async def test_match_with_ored_node_labels(self):
        """MATCH (n:A|B) unions nodes from labels A and B."""
        await Runner("""
            CREATE VIRTUAL (:Cat) AS {
                UNWIND [
                    {id: 1, name: 'Whiskers'},
                    {id: 2, name: 'Mittens'}
                ] AS record
                RETURN record.id AS id, record.name AS name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Dog) AS {
                UNWIND [
                    {id: 3, name: 'Rex'},
                    {id: 4, name: 'Buddy'}
                ] AS record
                RETURN record.id AS id, record.name AS name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Fish) AS {
                UNWIND [
                    {id: 5, name: 'Nemo'}
                ] AS record
                RETURN record.id AS id, record.name AS name
            }
        """).run()
        runner = Runner("MATCH (n:Cat|Dog) RETURN n ORDER BY n.id")
        await runner.run()
        results = runner.results
        assert len(results) == 4
        names = [r["n"]["name"] for r in results]
        assert "Whiskers" in names
        assert "Mittens" in names
        assert "Rex" in names
        assert "Buddy" in names
        assert "Nemo" not in names

    @pytest.mark.asyncio
    async def test_match_with_ored_node_labels_returns_correct_label(self):
        """ORed node labels: ``labels(n)`` reports the matched label per row."""
        runner = Runner(
            "MATCH (n:Cat|Dog) RETURN n.name AS name, labels(n) AS lbls ORDER BY n.id"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 4
        assert results[0] == {"name": "Whiskers", "lbls": ["Cat"]}
        assert results[2] == {"name": "Rex", "lbls": ["Dog"]}

    @pytest.mark.asyncio
    async def test_match_with_ored_node_labels_with_optional_colon_syntax(self):
        """``MATCH (n:A|:B)`` accepts an extra colon before the second label."""
        runner = Runner("MATCH (n:Cat|:Dog) RETURN n ORDER BY n.id")
        await runner.run()
        results = runner.results
        assert len(results) == 4

    @pytest.mark.asyncio
    async def test_match_with_untyped_relationship_unions_all_relationship_types(self):
        """Test match with untyped relationship unions all relationship types."""
        await Runner(
            """
            CREATE VIRTUAL (:UntypedCity) AS {
                unwind [
                    {id: 1, name: 'NYC'},
                    {id: 2, name: 'LA'},
                    {id: 3, name: 'Chicago'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:UntypedCity)-[:UT_FLIGHT]-(:UntypedCity) AS {
                unwind [
                    {left_id: 1, right_id: 2, carrier: 'Delta'}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id, record.carrier as carrier
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:UntypedCity)-[:UT_TRAIN]-(:UntypedCity) AS {
                unwind [
                    {left_id: 1, right_id: 3, carrier: 'Amtrak'}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id, record.carrier as carrier
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (a:UntypedCity)-[r]->(b:UntypedCity)
            RETURN a.name AS from, b.name AS to, r.type AS type
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0] == {"from": "NYC", "to": "LA", "type": "UT_FLIGHT"}
        assert results[1] == {"from": "NYC", "to": "Chicago", "type": "UT_TRAIN"}

    @pytest.mark.asyncio
    async def test_match_with_untyped_anonymous_relationship(self):
        """Test match with untyped anonymous relationship."""
        await Runner(
            """
            CREATE VIRTUAL (:UntypedAnimal) AS {
                unwind [
                    {id: 1, name: 'Cat'},
                    {id: 2, name: 'Dog'},
                    {id: 3, name: 'Fish'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:UntypedAnimal)-[:UT_CHASES]-(:UntypedAnimal) AS {
                unwind [
                    {left_id: 1, right_id: 2}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:UntypedAnimal)-[:UT_EATS]-(:UntypedAnimal) AS {
                unwind [
                    {left_id: 1, right_id: 3}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (a:UntypedAnimal)-[]->(b:UntypedAnimal)
            RETURN a.name AS from, b.name AS to
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0] == {"from": "Cat", "to": "Dog"}
        assert results[1] == {"from": "Cat", "to": "Fish"}

    @pytest.mark.asyncio
    async def test_relationship_properties_accessible_via_both_direct_access_and_properties(self):
        """Test relationship properties accessible via both direct access and properties()."""
        await Runner(
            """
            CREATE VIRTUAL (:RPerson) AS {
                unwind [
                    {id: 1, name: 'Alice'},
                    {id: 2, name: 'Bob'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:RPerson)-[:RKNOWS]-(:RPerson) AS {
                unwind [
                    {left_id: 1, right_id: 2, since: 2020, strength: 'strong'}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id, record.since as since, record.strength as strength
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (a:RPerson)-[r:RKNOWS]->(b:RPerson)
            RETURN a.name AS from, b.name AS to, r.since AS since, r.strength AS strength, properties(r).since AS propSince
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 1
        assert results[0] == {"from": "Alice", "to": "Bob", "since": 2020, "strength": "strong", "propSince": 2020}

    @pytest.mark.asyncio
    async def test_coalesce_returns_first_non_null_value(self):
        """Test coalesce returns first non-null value."""
        runner = Runner("RETURN coalesce(null, null, 'hello', 'world') as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": "hello"}

    @pytest.mark.asyncio
    async def test_coalesce_returns_first_argument_when_not_null(self):
        """Test coalesce returns first argument when not null."""
        runner = Runner("RETURN coalesce('first', 'second') as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": "first"}

    @pytest.mark.asyncio
    async def test_coalesce_returns_null_when_all_arguments_are_null(self):
        """Test coalesce returns null when all arguments are null."""
        runner = Runner("RETURN coalesce(null, null, null) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": None}

    @pytest.mark.asyncio
    async def test_coalesce_with_single_non_null_argument(self):
        """Test coalesce with single non-null argument."""
        runner = Runner("RETURN coalesce(42) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": 42}

    @pytest.mark.asyncio
    async def test_coalesce_with_mixed_types(self):
        """Test coalesce with mixed types."""
        runner = Runner("RETURN coalesce(null, 42, 'hello') as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": 42}

    @pytest.mark.asyncio
    async def test_coalesce_with_property_access(self):
        """Test coalesce with property access."""
        runner = Runner("WITH {name: 'Alice'} AS person RETURN coalesce(person.nickname, person.name) as result")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"result": "Alice"}

    # ============================================================
    # Temporal / Time Functions
    # ============================================================

    @pytest.mark.asyncio
    async def test_datetime_returns_current_datetime_object(self):
        """Test datetime() returns current datetime object."""
        import time
        before = int(time.time() * 1000)
        runner = Runner("RETURN datetime() AS dt")
        await runner.run()
        after = int(time.time() * 1000)
        results = runner.results
        assert len(results) == 1
        dt = results[0]["dt"]
        assert dt is not None
        assert isinstance(dt["year"], int)
        assert isinstance(dt["month"], int)
        assert isinstance(dt["day"], int)
        assert isinstance(dt["hour"], int)
        assert isinstance(dt["minute"], int)
        assert isinstance(dt["second"], int)
        assert isinstance(dt["millisecond"], int)
        assert isinstance(dt["epochMillis"], int)
        assert isinstance(dt["epochSeconds"], int)
        assert isinstance(dt["dayOfWeek"], int)
        assert isinstance(dt["dayOfYear"], int)
        assert isinstance(dt["quarter"], int)
        assert isinstance(dt["formatted"], str)
        # epochMillis should be between before and after
        assert dt["epochMillis"] >= before
        assert dt["epochMillis"] <= after

    @pytest.mark.asyncio
    async def test_datetime_with_iso_string_argument(self):
        """Test datetime() with ISO string argument."""
        runner = Runner("RETURN datetime('2025-06-15T12:30:45.123Z') AS dt")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        dt = results[0]["dt"]
        assert dt["year"] == 2025
        assert dt["month"] == 6
        assert dt["day"] == 15
        assert dt["hour"] == 12
        assert dt["minute"] == 30
        assert dt["second"] == 45
        assert dt["millisecond"] == 123
        assert dt["formatted"] == "2025-06-15T12:30:45.123Z"

    @pytest.mark.asyncio
    async def test_datetime_property_access(self):
        """Test datetime() property access."""
        runner = Runner(
            "WITH datetime('2025-06-15T12:30:45.123Z') AS dt RETURN dt.year AS year, dt.month AS month, dt.day AS day"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"year": 2025, "month": 6, "day": 15}

    @pytest.mark.asyncio
    async def test_date_returns_current_date_object(self):
        """Test date() returns current date object."""
        runner = Runner("RETURN date() AS d")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        d = results[0]["d"]
        assert d is not None
        assert isinstance(d["year"], int)
        assert isinstance(d["month"], int)
        assert isinstance(d["day"], int)
        assert isinstance(d["epochMillis"], int)
        assert isinstance(d["dayOfWeek"], int)
        assert isinstance(d["dayOfYear"], int)
        assert isinstance(d["quarter"], int)
        assert isinstance(d["formatted"], str)
        # Should not have time fields
        assert "hour" not in d
        assert "minute" not in d

    @pytest.mark.asyncio
    async def test_date_with_iso_date_string(self):
        """Test date() with ISO date string."""
        runner = Runner("RETURN date('2025-06-15') AS d")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        d = results[0]["d"]
        assert d["year"] == 2025
        assert d["month"] == 6
        assert d["day"] == 15
        assert d["formatted"] == "2025-06-15"

    @pytest.mark.asyncio
    async def test_date_dayofweek_and_quarter(self):
        """Test date() dayOfWeek and quarter."""
        # 2025-06-15 is a Sunday
        runner = Runner("RETURN date('2025-06-15') AS d")
        await runner.run()
        d = runner.results[0]["d"]
        assert d["dayOfWeek"] == 7  # Sunday = 7 in ISO
        assert d["quarter"] == 2  # June = Q2

    @pytest.mark.asyncio
    async def test_time_returns_current_utc_time(self):
        """Test time() returns current UTC time."""
        runner = Runner("RETURN time() AS t")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        t = results[0]["t"]
        assert isinstance(t["hour"], int)
        assert isinstance(t["minute"], int)
        assert isinstance(t["second"], int)
        assert isinstance(t["millisecond"], int)
        assert isinstance(t["formatted"], str)
        assert t["formatted"].endswith("Z")  # UTC time ends in Z

    @pytest.mark.asyncio
    async def test_localtime_returns_current_local_time(self):
        """Test localtime() returns current local time."""
        runner = Runner("RETURN localtime() AS t")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        t = results[0]["t"]
        assert isinstance(t["hour"], int)
        assert isinstance(t["minute"], int)
        assert isinstance(t["second"], int)
        assert isinstance(t["millisecond"], int)
        assert isinstance(t["formatted"], str)
        assert not t["formatted"].endswith("Z")  # Local time does not end in Z

    @pytest.mark.asyncio
    async def test_localdatetime_returns_current_local_datetime(self):
        """Test localdatetime() returns current local datetime."""
        runner = Runner("RETURN localdatetime() AS dt")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        dt = results[0]["dt"]
        assert isinstance(dt["year"], int)
        assert isinstance(dt["month"], int)
        assert isinstance(dt["day"], int)
        assert isinstance(dt["hour"], int)
        assert isinstance(dt["minute"], int)
        assert isinstance(dt["second"], int)
        assert isinstance(dt["millisecond"], int)
        assert isinstance(dt["epochMillis"], int)
        assert isinstance(dt["formatted"], str)
        assert not dt["formatted"].endswith("Z")  # Local datetime does not end in Z

    @pytest.mark.asyncio
    async def test_localdatetime_with_string_argument(self):
        """Test localdatetime() with string argument."""
        runner = Runner("RETURN localdatetime('2025-01-20T08:15:30.500') AS dt")
        await runner.run()
        dt = runner.results[0]["dt"]
        assert isinstance(dt["year"], int)
        assert isinstance(dt["hour"], int)
        assert dt["epochMillis"] is not None

    @pytest.mark.asyncio
    async def test_timestamp_returns_epoch_millis(self):
        """Test timestamp() returns epoch millis."""
        import time
        before = int(time.time() * 1000)
        runner = Runner("RETURN timestamp() AS ts")
        await runner.run()
        after = int(time.time() * 1000)
        results = runner.results
        assert len(results) == 1
        ts = results[0]["ts"]
        assert isinstance(ts, int)
        assert ts >= before
        assert ts <= after

    @pytest.mark.asyncio
    async def test_datetime_epochmillis_matches_timestamp(self):
        """Test datetime() epochMillis matches timestamp()."""
        runner = Runner(
            "WITH datetime() AS dt, timestamp() AS ts RETURN dt.epochMillis AS dtMillis, ts AS tsMillis"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        # They should be very close (within a few ms)
        assert abs(results[0]["dtMillis"] - results[0]["tsMillis"]) < 100

    @pytest.mark.asyncio
    async def test_date_with_property_access_in_where(self):
        """Test date() with property access in WHERE."""
        runner = Runner(
            "UNWIND [1, 2, 3] AS x WITH x, date('2025-06-15') AS d WHERE d.quarter = 2 RETURN x"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3  # All 3 pass through since Q2 = 2

    @pytest.mark.asyncio
    async def test_datetime_with_map_argument(self):
        """Test datetime() with map argument."""
        runner = Runner(
            "RETURN datetime({year: 2024, month: 12, day: 25, hour: 10, minute: 30}) AS dt"
        )
        await runner.run()
        dt = runner.results[0]["dt"]
        assert dt["year"] == 2024
        assert dt["month"] == 12
        assert dt["day"] == 25
        assert dt["quarter"] == 4  # December = Q4

    @pytest.mark.asyncio
    async def test_date_with_map_argument(self):
        """Test date() with map argument."""
        runner = Runner(
            "RETURN date({year: 2025, month: 3, day: 1}) AS d"
        )
        await runner.run()
        d = runner.results[0]["d"]
        assert d["year"] == 2025
        assert d["month"] == 3
        assert d["day"] == 1
        assert d["quarter"] == 1  # March = Q1

    @pytest.mark.asyncio
    async def test_id_function_with_node(self):
        """Test id() function with a graph node."""
        await Runner(
            """
            CREATE VIRTUAL (:Person) AS {
                UNWIND [
                    {id: 1, name: 'Alice'},
                    {id: 2, name: 'Bob'}
                ] AS record
                RETURN record.id AS id, record.name AS name
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (n:Person)
            RETURN id(n) AS nodeId
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0] == {"nodeId": 1}
        assert results[1] == {"nodeId": 2}

    @pytest.mark.asyncio
    async def test_id_function_with_null(self):
        """Test id() function with null."""
        runner = Runner("RETURN id(null) AS nodeId")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"nodeId": None}

    @pytest.mark.asyncio
    async def test_id_function_with_relationship(self):
        """Test id() function with a relationship."""
        await Runner(
            """
            CREATE VIRTUAL (:City) AS {
                UNWIND [
                    {id: 1, name: 'New York'},
                    {id: 2, name: 'Boston'}
                ] AS record
                RETURN record.id AS id, record.name AS name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:City)-[:CONNECTED_TO]-(:City) AS {
                UNWIND [
                    {left_id: 1, right_id: 2}
                ] AS record
                RETURN record.left_id AS left_id, record.right_id AS right_id
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (a:City)-[r:CONNECTED_TO]->(b:City)
            RETURN id(r) AS relId
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 1
        assert results[0] == {"relId": "CONNECTED_TO"}

    @pytest.mark.asyncio
    async def test_elementid_function_with_node(self):
        """Test elementId() function with a graph node."""
        await Runner(
            """
            CREATE VIRTUAL (:Person) AS {
                UNWIND [
                    {id: 1, name: 'Alice'},
                    {id: 2, name: 'Bob'}
                ] AS record
                RETURN record.id AS id, record.name AS name
            }
            """
        ).run()
        match = Runner(
            """
            MATCH (n:Person)
            RETURN elementId(n) AS eid
            """
        )
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0] == {"eid": "1"}
        assert results[1] == {"eid": "2"}

    @pytest.mark.asyncio
    async def test_elementid_function_with_null(self):
        """Test elementId() function with null."""
        runner = Runner("RETURN elementId(null) AS eid")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"eid": None}

    @pytest.mark.asyncio
    async def test_labels_function_with_node(self):
        """Test labels() function with a graph node."""
        await Runner("""
            CREATE VIRTUAL (:Person) AS {
                UNWIND [
                    {id: 1, name: 'Alice'},
                    {id: 2, name: 'Bob'}
                ] AS record
                RETURN record.id AS id, record.name AS name
            }
        """).run()
        match = Runner("""
            MATCH (n:Person)
            RETURN labels(n) AS nodeLabels
        """)
        await match.run()
        results = match.results
        assert len(results) == 2
        assert results[0] == {"nodeLabels": ["Person"]}
        assert results[1] == {"nodeLabels": ["Person"]}

    @pytest.mark.asyncio
    async def test_labels_function_with_null(self):
        """Test labels() function with null."""
        runner = Runner("RETURN labels(null) AS nodeLabels")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"nodeLabels": None}

    @pytest.mark.asyncio
    async def test_head_function(self):
        """Test head() function."""
        runner = Runner("RETURN head([1, 2, 3]) AS h")
        await runner.run()
        assert len(runner.results) == 1
        assert runner.results[0] == {"h": 1}

    @pytest.mark.asyncio
    async def test_head_function_with_empty_list(self):
        """Test head() function with empty list."""
        runner = Runner("RETURN head([]) AS h")
        await runner.run()
        assert runner.results[0] == {"h": None}

    @pytest.mark.asyncio
    async def test_head_function_with_null(self):
        """Test head() function with null."""
        runner = Runner("RETURN head(null) AS h")
        await runner.run()
        assert runner.results[0] == {"h": None}

    @pytest.mark.asyncio
    async def test_tail_function(self):
        """Test tail() function."""
        runner = Runner("RETURN tail([1, 2, 3]) AS t")
        await runner.run()
        assert len(runner.results) == 1
        assert runner.results[0] == {"t": [2, 3]}

    @pytest.mark.asyncio
    async def test_tail_function_with_single_element(self):
        """Test tail() function with single element."""
        runner = Runner("RETURN tail([1]) AS t")
        await runner.run()
        assert runner.results[0] == {"t": []}

    @pytest.mark.asyncio
    async def test_tail_function_with_null(self):
        """Test tail() function with null."""
        runner = Runner("RETURN tail(null) AS t")
        await runner.run()
        assert runner.results[0] == {"t": None}

    @pytest.mark.asyncio
    async def test_last_function(self):
        """Test last() function."""
        runner = Runner("RETURN last([1, 2, 3]) AS l")
        await runner.run()
        assert len(runner.results) == 1
        assert runner.results[0] == {"l": 3}

    @pytest.mark.asyncio
    async def test_last_function_with_empty_list(self):
        """Test last() function with empty list."""
        runner = Runner("RETURN last([]) AS l")
        await runner.run()
        assert runner.results[0] == {"l": None}

    @pytest.mark.asyncio
    async def test_last_function_with_null(self):
        """Test last() function with null."""
        runner = Runner("RETURN last(null) AS l")
        await runner.run()
        assert runner.results[0] == {"l": None}

    @pytest.mark.asyncio
    async def test_tointeger_function_with_string(self):
        """Test toInteger() function with string."""
        runner = Runner('RETURN toInteger("42") AS i')
        await runner.run()
        assert runner.results[0] == {"i": 42}

    @pytest.mark.asyncio
    async def test_tointeger_function_with_float(self):
        """Test toInteger() function with float."""
        runner = Runner("RETURN toInteger(3.14) AS i")
        await runner.run()
        assert runner.results[0] == {"i": 3}

    @pytest.mark.asyncio
    async def test_tointeger_function_with_boolean(self):
        """Test toInteger() function with boolean."""
        runner = Runner("RETURN toInteger(true) AS i")
        await runner.run()
        assert runner.results[0] == {"i": 1}

    @pytest.mark.asyncio
    async def test_tointeger_function_with_null(self):
        """Test toInteger() function with null."""
        runner = Runner("RETURN toInteger(null) AS i")
        await runner.run()
        assert runner.results[0] == {"i": None}

    @pytest.mark.asyncio
    async def test_tofloat_function_with_string(self):
        """Test toFloat() function with string."""
        runner = Runner('RETURN toFloat("3.14") AS f')
        await runner.run()
        assert runner.results[0] == {"f": 3.14}

    @pytest.mark.asyncio
    async def test_tofloat_function_with_integer(self):
        """Test toFloat() function with integer."""
        runner = Runner("RETURN toFloat(42) AS f")
        await runner.run()
        assert runner.results[0] == {"f": 42}

    @pytest.mark.asyncio
    async def test_tofloat_function_with_boolean(self):
        """Test toFloat() function with boolean."""
        runner = Runner("RETURN toFloat(true) AS f")
        await runner.run()
        assert runner.results[0] == {"f": 1.0}

    @pytest.mark.asyncio
    async def test_tofloat_function_with_null(self):
        """Test toFloat() function with null."""
        runner = Runner("RETURN toFloat(null) AS f")
        await runner.run()
        assert runner.results[0] == {"f": None}

    @pytest.mark.asyncio
    async def test_duration_with_iso_8601_string(self):
        """Test duration() with ISO 8601 string."""
        runner = Runner("RETURN duration('P1Y2M3DT4H5M6S') AS d")
        await runner.run()
        d = runner.results[0]["d"]
        assert d["years"] == 1
        assert d["months"] == 2
        assert d["days"] == 3
        assert d["hours"] == 4
        assert d["minutes"] == 5
        assert d["seconds"] == 6
        assert d["totalMonths"] == 14
        assert d["formatted"] == "P1Y2M3DT4H5M6S"

    @pytest.mark.asyncio
    async def test_duration_with_map_argument(self):
        """Test duration() with map argument."""
        runner = Runner("RETURN duration({days: 14, hours: 16}) AS d")
        await runner.run()
        d = runner.results[0]["d"]
        assert d["days"] == 14
        assert d["hours"] == 16
        assert d["totalDays"] == 14
        assert d["totalSeconds"] == 57600

    @pytest.mark.asyncio
    async def test_duration_with_weeks(self):
        """Test duration() with weeks."""
        runner = Runner("RETURN duration('P2W') AS d")
        await runner.run()
        d = runner.results[0]["d"]
        assert d["weeks"] == 2
        assert d["days"] == 14
        assert d["totalDays"] == 14

    @pytest.mark.asyncio
    async def test_duration_with_null(self):
        """Test duration() with null."""
        runner = Runner("RETURN duration(null) AS d")
        await runner.run()
        assert runner.results[0] == {"d": None}

    @pytest.mark.asyncio
    async def test_duration_with_time_only(self):
        """Test duration() with time-only string."""
        runner = Runner("RETURN duration('PT2H30M') AS d")
        await runner.run()
        d = runner.results[0]["d"]
        assert d["hours"] == 2
        assert d["minutes"] == 30
        assert d["totalSeconds"] == 9000
        assert d["formatted"] == "PT2H30M"

    # ORDER BY tests

    @pytest.mark.asyncio
    async def test_order_by_ascending(self):
        """Test ORDER BY ascending (default)."""
        runner = Runner("unwind [3, 1, 2] as x return x order by x")
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"x": 1}
        assert results[1] == {"x": 2}
        assert results[2] == {"x": 3}

    @pytest.mark.asyncio
    async def test_order_by_descending(self):
        """Test ORDER BY descending."""
        runner = Runner("unwind [3, 1, 2] as x return x order by x desc")
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"x": 3}
        assert results[1] == {"x": 2}
        assert results[2] == {"x": 1}

    @pytest.mark.asyncio
    async def test_order_by_ascending_explicit(self):
        """Test ORDER BY with explicit ASC."""
        runner = Runner("unwind [3, 1, 2] as x return x order by x asc")
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"x": 1}
        assert results[1] == {"x": 2}
        assert results[2] == {"x": 3}

    @pytest.mark.asyncio
    async def test_order_by_with_multiple_fields(self):
        """Test ORDER BY with multiple sort fields."""
        runner = Runner(
            "unwind [{name: 'Alice', age: 30}, {name: 'Bob', age: 25}, {name: 'Alice', age: 25}] as person "
            "return person.name as name, person.age as age "
            "order by name asc, age asc"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"name": "Alice", "age": 25}
        assert results[1] == {"name": "Alice", "age": 30}
        assert results[2] == {"name": "Bob", "age": 25}

    @pytest.mark.asyncio
    async def test_order_by_with_strings(self):
        """Test ORDER BY with string values."""
        runner = Runner(
            "unwind ['banana', 'apple', 'cherry'] as fruit return fruit order by fruit"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"fruit": "apple"}
        assert results[1] == {"fruit": "banana"}
        assert results[2] == {"fruit": "cherry"}

    @pytest.mark.asyncio
    async def test_order_by_with_aggregated_return(self):
        """Test ORDER BY with aggregated RETURN."""
        runner = Runner(
            "unwind [1, 1, 2, 2, 3, 3] as x "
            "return x, count(x) as cnt "
            "order by x desc"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"x": 3, "cnt": 2}
        assert results[1] == {"x": 2, "cnt": 2}
        assert results[2] == {"x": 1, "cnt": 2}

    @pytest.mark.asyncio
    async def test_order_by_with_limit(self):
        """Test ORDER BY combined with LIMIT."""
        runner = Runner(
            "unwind [3, 1, 4, 1, 5, 9, 2, 6] as x return x order by x limit 3"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"x": 1}
        assert results[1] == {"x": 1}
        assert results[2] == {"x": 2}

    @pytest.mark.asyncio
    async def test_order_by_on_aggregated_with_sorts_groups(self):
        """Test ORDER BY on an aggregating WITH sorts the groups."""
        runner = Runner(
            "unwind [{name: 'Sarah', event: 1}, {name: 'Priya', event: 1}, "
            "{name: 'Priya', event: 2}] as row "
            "with row.name as participant, count(distinct row.event) as meetingCount "
            "order by meetingCount desc "
            "return participant, meetingCount"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"participant": "Priya", "meetingCount": 2}
        assert results[1] == {"participant": "Sarah", "meetingCount": 1}

    @pytest.mark.asyncio
    async def test_order_by_with_limit_on_aggregated_with(self):
        """Test ORDER BY with LIMIT on an aggregating WITH keeps the top group."""
        runner = Runner(
            "unwind [{name: 'Sarah', event: 1}, {name: 'Priya', event: 1}, "
            "{name: 'Priya', event: 2}] as row "
            "with row.name as participant, count(distinct row.event) as meetingCount "
            "order by meetingCount desc "
            "limit 1 "
            "return participant"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"participant": "Priya"}

    @pytest.mark.asyncio
    async def test_order_by_ascending_with_limit_on_aggregated_with(self):
        """Test ascending ORDER BY on an aggregating WITH keeps the bottom group."""
        runner = Runner(
            "unwind [{name: 'Sarah', event: 1}, {name: 'Priya', event: 1}, "
            "{name: 'Priya', event: 2}] as row "
            "with row.name as participant, count(distinct row.event) as meetingCount "
            "order by meetingCount asc "
            "limit 1 "
            "return participant"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"participant": "Sarah"}

    @pytest.mark.asyncio
    async def test_order_by_expression_on_aggregated_with(self):
        """Test ORDER BY with a non-alias expression on an aggregating WITH."""
        runner = Runner(
            "unwind [{name: 'sarah', event: 1}, {name: 'PRIYA', event: 1}, "
            "{name: 'bob', event: 7}] as row "
            "with row.name as participant, count(distinct row.event) as meetingCount "
            "order by toLower(participant) asc "
            "return participant"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"participant": "bob"}
        assert results[1] == {"participant": "PRIYA"}
        assert results[2] == {"participant": "sarah"}

    @pytest.mark.asyncio
    async def test_order_by_expression_on_aggregated_return(self):
        """Test ORDER BY with a non-alias expression on an aggregating RETURN."""
        runner = Runner(
            "unwind [{name: 'sarah', event: 1}, {name: 'PRIYA', event: 1}, "
            "{name: 'bob', event: 7}] as row "
            "return row.name as participant, count(distinct row.event) as meetingCount "
            "order by toLower(participant) asc"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0]["participant"] == "bob"
        assert results[1]["participant"] == "PRIYA"
        assert results[2]["participant"] == "sarah"

    @pytest.mark.asyncio
    async def test_order_by_aggregate_then_expression_on_aggregated_with(self):
        """Test multi-key ORDER BY mixing an alias and an expression."""
        runner = Runner(
            "unwind [{name: 'sarah', event: 1}, {name: 'PRIYA', event: 1}, "
            "{name: 'PRIYA', event: 2}, {name: 'bob', event: 7}] as row "
            "with row.name as participant, count(distinct row.event) as meetingCount "
            "order by meetingCount desc, toLower(participant) asc "
            "return participant, meetingCount"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"participant": "PRIYA", "meetingCount": 2}
        assert results[1] == {"participant": "bob", "meetingCount": 1}
        assert results[2] == {"participant": "sarah", "meetingCount": 1}

    @pytest.mark.asyncio
    async def test_limit_with_order_by_on_aggregated_return(self):
        """Test LIMIT truncates a sorted aggregating RETURN."""
        runner = Runner(
            "unwind [{name: 'First', event: 1}, {name: 'Winner', event: 2}, "
            "{name: 'Winner', event: 3}] as row "
            "return row.name as participant, count(distinct row.event) as meetingCount "
            "order by meetingCount desc "
            "limit 1"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"participant": "Winner", "meetingCount": 2}

    @pytest.mark.asyncio
    async def test_limit_without_order_by_on_aggregated_return(self):
        """Test LIMIT truncates an unsorted aggregating RETURN."""
        runner = Runner("unwind [1, 1, 2, 2, 3, 3] as x return x, count(x) as cnt limit 2")
        await runner.run()
        results = runner.results
        assert len(results) == 2

    @pytest.mark.asyncio
    async def test_limit_larger_than_group_count_on_aggregated_return(self):
        """Test a LIMIT above the group count returns every group."""
        runner = Runner(
            "unwind [1, 1, 2, 2] as x return x, count(x) as cnt order by x asc limit 10"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"x": 1, "cnt": 2}
        assert results[1] == {"x": 2, "cnt": 2}

    @pytest.mark.asyncio
    async def test_unaliased_property_access_keeps_column_name(self):
        """Test an un-aliased property access is named after its source text."""
        runner = Runner("unwind [{a: 1, b: 2}] as r return r.a, r.b")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"r.a": 1, "r.b": 2}

    @pytest.mark.asyncio
    async def test_unaliased_nested_property_access_keeps_column_name(self):
        """Test a nested un-aliased property access keeps the full path."""
        runner = Runner("unwind [{a: {b: 7}}] as r return r.a.b")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"r.a.b": 7}

    @pytest.mark.asyncio
    async def test_unnameable_expressions_fall_back_to_expr_n(self):
        """Test expressions without a readable name still use exprN."""
        runner = Runner("unwind [{a: 1}] as r return r.a + 1, r['a'], 42")
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert list(results[0].keys()) == ["expr0", "expr1", "expr2"]

    @pytest.mark.asyncio
    async def test_order_by_with_where(self):
        """Test ORDER BY combined with WHERE."""
        runner = Runner(
            "unwind [3, 1, 4, 1, 5, 9, 2, 6] as x return x where x > 2 order by x desc"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 5
        assert results[0] == {"x": 9}
        assert results[1] == {"x": 6}
        assert results[2] == {"x": 5}
        assert results[3] == {"x": 4}
        assert results[4] == {"x": 3}

    @pytest.mark.asyncio
    async def test_order_by_with_property_access_expression(self):
        """Test ORDER BY with property access expression."""
        runner = Runner(
            "unwind [{name: 'Charlie', age: 30}, {name: 'Alice', age: 25}, {name: 'Bob', age: 35}] as person "
            "return person.name as name, person.age as age "
            "order by person.name asc"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"name": "Alice", "age": 25}
        assert results[1] == {"name": "Bob", "age": 35}
        assert results[2] == {"name": "Charlie", "age": 30}

    @pytest.mark.asyncio
    async def test_order_by_with_function_expression(self):
        """Test ORDER BY with function expression."""
        runner = Runner(
            "unwind ['BANANA', 'apple', 'Cherry'] as fruit "
            "return fruit "
            "order by toLower(fruit)"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"fruit": "apple"}
        assert results[1] == {"fruit": "BANANA"}
        assert results[2] == {"fruit": "Cherry"}

    @pytest.mark.asyncio
    async def test_order_by_with_function_expression_descending(self):
        """Test ORDER BY with function expression descending."""
        runner = Runner(
            "unwind ['BANANA', 'apple', 'Cherry'] as fruit "
            "return fruit "
            "order by toLower(fruit) desc"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"fruit": "Cherry"}
        assert results[1] == {"fruit": "BANANA"}
        assert results[2] == {"fruit": "apple"}

    @pytest.mark.asyncio
    async def test_order_by_with_nested_function_expression(self):
        """Test ORDER BY with nested function expression."""
        runner = Runner(
            "unwind ['Alice', 'Bob', 'ALICE', 'bob'] as name "
            "return name "
            "order by string_distance(toLower(name), toLower('alice')) asc"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 4
        # 'Alice' and 'ALICE' have distance 0 from 'alice', should come first
        assert results[0]["name"] == "Alice"
        assert results[1]["name"] == "ALICE"
        # 'Bob' and 'bob' have higher distance from 'alice'
        assert results[2]["name"] == "Bob"
        assert results[3]["name"] == "bob"

    @pytest.mark.asyncio
    async def test_order_by_with_arithmetic_expression(self):
        """Test ORDER BY with arithmetic expression."""
        runner = Runner(
            "unwind [{a: 3, b: 1}, {a: 1, b: 5}, {a: 2, b: 2}] as item "
            "return item.a as a, item.b as b "
            "order by item.a + item.b asc"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"a": 3, "b": 1}  # sum = 4
        assert results[1] == {"a": 2, "b": 2}  # sum = 4
        assert results[2] == {"a": 1, "b": 5}  # sum = 6

    @pytest.mark.asyncio
    async def test_order_by_expression_does_not_leak_synthetic_keys(self):
        """Test ORDER BY expression does not leak synthetic keys."""
        runner = Runner(
            "unwind ['B', 'a', 'C'] as x "
            "return x "
            "order by toLower(x) asc"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        # Results should only contain 'x', no extra keys
        for r in results:
            assert list(r.keys()) == ["x"]
        assert results[0] == {"x": "a"}
        assert results[1] == {"x": "B"}
        assert results[2] == {"x": "C"}

    @pytest.mark.asyncio
    async def test_order_by_with_expression_and_limit(self):
        """Test ORDER BY with expression and limit."""
        runner = Runner(
            "unwind ['BANANA', 'apple', 'Cherry', 'date', 'ELDERBERRY'] as fruit "
            "return fruit "
            "order by toLower(fruit) asc "
            "limit 3"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"fruit": "apple"}
        assert results[1] == {"fruit": "BANANA"}
        assert results[2] == {"fruit": "Cherry"}

    @pytest.mark.asyncio
    async def test_order_by_with_mixed_simple_and_expression_fields(self):
        """Test ORDER BY with mixed simple and expression fields."""
        runner = Runner(
            "unwind [{name: 'Alice', score: 3}, {name: 'Alice', score: 1}, {name: 'Bob', score: 2}] as item "
            "return item.name as name, item.score as score "
            "order by name asc, item.score desc"
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"name": "Alice", "score": 3}  # Alice, score 3 desc
        assert results[1] == {"name": "Alice", "score": 1}  # Alice, score 1 desc
        assert results[2] == {"name": "Bob", "score": 2}    # Bob

    @pytest.mark.asyncio
    async def test_order_by_property_of_alias_shadowed_match_variable(self):
        """Regression: ORDER BY peer.name where the projection ``peer.name AS peer``
        shadows a variable bound by a chained MATCH must still resolve ``peer``
        to the matched node, not the projected scalar.
        """
        await Runner(
            """
            CREATE VIRTUAL (:OrderShadowEmp) AS {
                unwind [
                    {id: 'alice', name: 'Zoe',   title: 'Eng'},
                    {id: 'carol', name: 'Carol', title: 'Eng'},
                    {id: 'dave',  name: 'Anna',  title: 'Eng'},
                    {id: 'bob',   name: 'Bob',   title: 'Mgr'}
                ] as r
                RETURN r.id as id, r.name as name, r.title as title
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:OrderShadowEmp)-[:REPORTS_TO]-(:OrderShadowEmp) AS {
                unwind [
                    {left_id: 'alice', right_id: 'bob'},
                    {left_id: 'carol', right_id: 'bob'},
                    {left_id: 'dave',  right_id: 'bob'}
                ] as r
                RETURN r.left_id as left_id, r.right_id as right_id
            }
            """
        ).run()
        runner = Runner(
            """
            MATCH (u:OrderShadowEmp {name: 'Zoe'})-[:REPORTS_TO]->(mgr:OrderShadowEmp)
            MATCH (mgr)<-[:REPORTS_TO]-(peer:OrderShadowEmp)
            RETURN mgr.name AS manager, peer.name AS peer, peer.title
            ORDER BY peer.name
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"manager": "Bob", "peer": "Anna",  "peer.title": "Eng"}
        assert results[1] == {"manager": "Bob", "peer": "Carol", "peer.title": "Eng"}
        assert results[2] == {"manager": "Bob", "peer": "Zoe",   "peer.title": "Eng"}

    @pytest.mark.asyncio
    async def test_delete_virtual_node_operation(self):
        """Test delete virtual node operation."""
        db = Database.get_instance()
        # Create a virtual node first
        create = Runner(
            """
            CREATE VIRTUAL (:PyDeleteTestPerson) AS {
                unwind [
                    {id: 1, name: 'Person 1'},
                    {id: 2, name: 'Person 2'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        )
        await create.run()
        assert db.get_node(Node(None, "PyDeleteTestPerson")) is not None

        # Delete the virtual node
        del_runner = Runner("DELETE VIRTUAL (:PyDeleteTestPerson)")
        await del_runner.run()
        assert len(del_runner.results) == 0
        assert db.get_node(Node(None, "PyDeleteTestPerson")) is None

    @pytest.mark.asyncio
    async def test_delete_virtual_node_then_match_throws(self):
        """Test that matching a deleted virtual node throws."""
        # Create a virtual node
        create = Runner(
            """
            CREATE VIRTUAL (:PyDeleteMatchPerson) AS {
                unwind [{id: 1, name: 'Alice'}] as record
                RETURN record.id as id, record.name as name
            }
            """
        )
        await create.run()

        # Verify it can be matched
        match1 = Runner("MATCH (n:PyDeleteMatchPerson) RETURN n")
        await match1.run()
        assert len(match1.results) == 1

        # Delete the virtual node
        del_runner = Runner("DELETE VIRTUAL (:PyDeleteMatchPerson)")
        await del_runner.run()

        # Matching should now throw since the node is gone
        match2 = Runner("MATCH (n:PyDeleteMatchPerson) RETURN n")
        with pytest.raises(ValueError):
            await match2.run()

    @pytest.mark.asyncio
    async def test_delete_virtual_relationship_operation(self):
        """Test delete virtual relationship operation."""
        db = Database.get_instance()
        # Create virtual nodes and relationship
        await Runner(
            """
            CREATE VIRTUAL (:PyDelRelUser) AS {
                unwind [
                    {id: 1, name: 'Alice'},
                    {id: 2, name: 'Bob'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()

        await Runner(
            """
            CREATE VIRTUAL (:PyDelRelUser)-[:PY_DEL_KNOWS]-(:PyDelRelUser) AS {
                unwind [
                    {left_id: 1, right_id: 2}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()

        # Verify relationship exists
        rel = Relationship()
        rel.type = "PY_DEL_KNOWS"
        assert db.get_relationship(rel) is not None

        # Delete the virtual relationship
        del_runner = Runner("DELETE VIRTUAL (:PyDelRelUser)-[:PY_DEL_KNOWS]-(:PyDelRelUser)")
        await del_runner.run()
        assert len(del_runner.results) == 0
        assert db.get_relationship(rel) is None

    @pytest.mark.asyncio
    async def test_delete_virtual_node_leaves_other_nodes_intact(self):
        """Test that deleting one virtual node leaves others intact."""
        db = Database.get_instance()
        # Create two virtual node types
        await Runner(
            """
            CREATE VIRTUAL (:PyKeepNode) AS {
                unwind [{id: 1, name: 'Keep'}] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()

        await Runner(
            """
            CREATE VIRTUAL (:PyRemoveNode) AS {
                unwind [{id: 2, name: 'Remove'}] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()

        assert db.get_node(Node(None, "PyKeepNode")) is not None
        assert db.get_node(Node(None, "PyRemoveNode")) is not None

        # Delete only one
        await Runner("DELETE VIRTUAL (:PyRemoveNode)").run()

        # The other should still exist
        assert db.get_node(Node(None, "PyKeepNode")) is not None
        assert db.get_node(Node(None, "PyRemoveNode")) is None

        # The remaining node can still be matched
        match = Runner("MATCH (n:PyKeepNode) RETURN n")
        await match.run()
        assert len(match.results) == 1
        assert match.results[0]["n"]["name"] == "Keep"

    @pytest.mark.asyncio
    async def test_return_alias_shadowing_graph_variable_in_same_return_clause(self):
        """Test that RETURN alias doesn't shadow graph variable in same clause.

        When RETURN mentor.displayName AS mentor is followed by mentor.jobTitle,
        the alias 'mentor' should not overwrite the graph node variable before
        subsequent expressions are parsed.
        """
        await Runner(
            """
            CREATE VIRTUAL (:PyMentorUser) AS {
                UNWIND [
                    {id: 1, displayName: 'Alice Smith', jobTitle: 'Senior Engineer', department: 'Engineering'},
                    {id: 2, displayName: 'Bob Jones', jobTitle: 'Staff Engineer', department: 'Engineering'},
                    {id: 3, displayName: 'Chloe Dubois', jobTitle: 'Junior Engineer', department: 'Engineering'}
                ] AS record
                RETURN record.id AS id, record.displayName AS displayName, record.jobTitle AS jobTitle, record.department AS department
            }
            """
        ).run()

        await Runner(
            """
            CREATE VIRTUAL (:PyMentorUser)-[:PY_MENTORS]-(:PyMentorUser) AS {
                UNWIND [
                    {left_id: 1, right_id: 3},
                    {left_id: 2, right_id: 3}
                ] AS record
                RETURN record.left_id AS left_id, record.right_id AS right_id
            }
            """
        ).run()

        runner = Runner(
            """
            MATCH (mentor:PyMentorUser)-[:PY_MENTORS]->(mentee:PyMentorUser)
            WHERE mentee.displayName = "Chloe Dubois"
            RETURN mentor.displayName AS mentor, mentor.jobTitle AS mentorJobTitle, mentor.department AS mentorDepartment
            """
        )
        await runner.run()
        results = runner.results

        assert len(results) == 2
        assert results[0] == {
            "mentor": "Alice Smith",
            "mentorJobTitle": "Senior Engineer",
            "mentorDepartment": "Engineering",
        }
        assert results[1] == {
            "mentor": "Bob Jones",
            "mentorJobTitle": "Staff Engineer",
            "mentorDepartment": "Engineering",
        }

    @pytest.mark.asyncio
    async def test_chained_optional_match_with_null_intermediate_node(self):
        """Test chained OPTIONAL MATCH where intermediate node is null doesn't crash."""
        # Chain: Alice -> Bob -> Charlie (no outgoing)
        await Runner(
            """
            CREATE VIRTUAL (:ChainEmp) AS {
                unwind [
                    {id: 1, name: 'Alice'},
                    {id: 2, name: 'Bob'},
                    {id: 3, name: 'Charlie'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:ChainEmp)-[:REPORTS_TO]-(:ChainEmp) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 3}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()

        # Alice -> Bob -> Charlie -> null -> null
        runner = Runner(
            """
            MATCH (u:ChainEmp)
            WHERE u.name = "Alice"
            OPTIONAL MATCH (u)-[:REPORTS_TO]->(m1:ChainEmp)
            OPTIONAL MATCH (m1)-[:REPORTS_TO]->(m2:ChainEmp)
            OPTIONAL MATCH (m2)-[:REPORTS_TO]->(m3:ChainEmp)
            OPTIONAL MATCH (m3)-[:REPORTS_TO]->(m4:ChainEmp)
            RETURN
                u.name AS user,
                m1.name AS manager1,
                m2.name AS manager2,
                m3.name AS manager3,
                m4.name AS manager4
            """
        )
        await runner.run()
        results = runner.results

        assert len(results) == 1
        assert results[0]["user"] == "Alice"
        assert results[0]["manager1"] == "Bob"
        assert results[0]["manager2"] == "Charlie"
        assert results[0]["manager3"] is None
        assert results[0]["manager4"] is None

    @pytest.mark.asyncio
    async def test_chained_optional_match_all_null_from_first_optional(self):
        """Test chained OPTIONAL MATCH where first optional returns null propagates nulls."""
        await Runner(
            """
            CREATE VIRTUAL (:ChainWorker) AS {
                unwind [
                    {id: 1, name: 'Solo'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:ChainWorker)-[:MANAGES]-(:ChainWorker) AS {
                unwind [] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()

        # Solo has no MANAGES relationship
        runner = Runner(
            """
            MATCH (u:ChainWorker)
            OPTIONAL MATCH (u)-[:MANAGES]->(m1:ChainWorker)
            OPTIONAL MATCH (m1)-[:MANAGES]->(m2:ChainWorker)
            OPTIONAL MATCH (m2)-[:MANAGES]->(m3:ChainWorker)
            RETURN
                u.name AS user,
                m1.name AS mgr1,
                m2.name AS mgr2,
                m3.name AS mgr3
            """
        )
        await runner.run()
        results = runner.results

        assert len(results) == 1
        assert results[0]["user"] == "Solo"
        assert results[0]["mgr1"] is None
        assert results[0]["mgr2"] is None
        assert results[0]["mgr3"] is None

    @pytest.mark.asyncio
    async def test_chained_optional_match_with_mixed_null_and_non_null_paths(self):
        """Test chained OPTIONAL MATCH with multiple start nodes having different chain depths."""
        await Runner(
            """
            CREATE VIRTUAL (:ChainStaff) AS {
                unwind [
                    {id: 1, name: 'Dev'},
                    {id: 2, name: 'Lead'},
                    {id: 3, name: 'Director'},
                    {id: 4, name: 'Intern'}
                ] as record
                RETURN record.id as id, record.name as name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:ChainStaff)-[:REPORTS_TO]-(:ChainStaff) AS {
                unwind [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 3}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
            """
        ).run()

        # Dev -> Lead -> Director -> null
        # Intern -> null -> null -> null
        runner = Runner(
            """
            MATCH (u:ChainStaff)
            WHERE u.name = "Dev" OR u.name = "Intern"
            OPTIONAL MATCH (u)-[:REPORTS_TO]->(m1:ChainStaff)
            OPTIONAL MATCH (m1)-[:REPORTS_TO]->(m2:ChainStaff)
            OPTIONAL MATCH (m2)-[:REPORTS_TO]->(m3:ChainStaff)
            RETURN
                u.name AS user,
                m1.name AS mgr1,
                m2.name AS mgr2,
                m3.name AS mgr3
            """
        )
        await runner.run()
        results = runner.results

        assert len(results) == 2
        dev = next(r for r in results if r["user"] == "Dev")
        assert dev["mgr1"] == "Lead"
        assert dev["mgr2"] == "Director"
        assert dev["mgr3"] is None
        intern = next(r for r in results if r["user"] == "Intern")
        assert intern["mgr1"] is None
        assert intern["mgr2"] is None
        assert intern["mgr3"] is None

    # ============================================================
    # Parameter pass-down / $args tests
    # ============================================================

    @pytest.mark.asyncio
    async def test_create_virtual_node_with_filter_pass_down_and_args_access_within_definition(self):
        """Test that inline property constraints are passed as $-parameters to virtual node definitions."""
        await Runner(
            """
            CREATE VIRTUAL (:ParamNode) AS {
                return coalesce($id, 0) AS id
            }
            """
        ).run()

        runner = Runner(
            """
            match (n:ParamNode {id: 42})
            return n.id AS id
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"id": 42}

    @pytest.mark.asyncio
    async def test_top_level_parameter_without_a_value_fails_at_run_time(self):
        """A top-level $name without a supplied value fails when the query runs."""
        runner = Runner("RETURN $id AS id")
        with pytest.raises(ValueError, match=r"Missing value for parameter \$id"):
            await runner.run()

    @pytest.mark.asyncio
    async def test_filter_pass_down_with_multiple_properties(self):
        """Test pass-down with multiple inline property constraints."""
        await Runner(
            """
            CREATE VIRTUAL (:MultiPropPyNode) AS {
                return coalesce($id, 0) AS id, coalesce($name, 'default') AS name
            }
            """
        ).run()

        runner = Runner(
            """
            match (n:MultiPropPyNode {id: 7, name: 'Alice'})
            return n.id AS id, n.name AS name
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"id": 7, "name": "Alice"}

    @pytest.mark.asyncio
    async def test_filter_pass_down_with_no_constraints_uses_defaults(self):
        """Test that when no constraints are provided, defaults are used."""
        await Runner(
            """
            CREATE VIRTUAL (:DefaultPyNode) AS {
                unwind [{id: 1, name: 'A'}, {id: 2, name: 'B'}] as record
                return coalesce($id, record.id) AS id, coalesce($name, record.name) AS name
            }
            """
        ).run()

        runner = Runner(
            """
            match (n:DefaultPyNode)
            return n.id AS id, n.name AS name
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"id": 1, "name": "A"}
        assert results[1] == {"id": 2, "name": "B"}

    @pytest.mark.asyncio
    async def test_filter_pass_down_from_where_clause_equality_predicate(self):
        """Test that simple equality predicates in WHERE are extracted and passed down."""
        await Runner(
            """
            CREATE VIRTUAL (:WherePyNode) AS {
                return coalesce($id, 0) AS id
            }
            """
        ).run()

        runner = Runner(
            """
            match (n:WherePyNode)
            where n.id = 99
            return n.id AS id
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"id": 99}

    @pytest.mark.asyncio
    async def test_filter_pass_down_from_where_clause_with_and_predicates(self):
        """Test that AND-joined equality predicates in WHERE are all extracted."""
        await Runner(
            """
            CREATE VIRTUAL (:WhereAndPyNode) AS {
                return coalesce($id, 0) AS id, coalesce($name, 'default') AS name
            }
            """
        ).run()

        runner = Runner(
            """
            match (n:WhereAndPyNode)
            where n.id = 5 and n.name = 'Bob'
            return n.id AS id, n.name AS name
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"id": 5, "name": "Bob"}

    @pytest.mark.asyncio
    async def test_filter_pass_down_from_where_clause_reversed_equality(self):
        """Test that reversed equality (value = n.prop) is also extracted."""
        await Runner(
            """
            CREATE VIRTUAL (:WhereRevPyNode) AS {
                return coalesce($id, 0) AS id
            }
            """
        ).run()

        runner = Runner(
            """
            match (n:WhereRevPyNode)
            where 77 = n.id
            return n.id AS id
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"id": 77}

    @pytest.mark.asyncio
    async def test_filter_pass_down_does_not_extract_non_equality_where_predicates(self):
        """Test that non-equality WHERE predicates are NOT extracted (post-filter only)."""
        await Runner(
            """
            CREATE VIRTUAL (:NonEqPyNode) AS {
                unwind range(1, 10) as i
                return i AS id
            }
            """
        ).run()

        runner = Runner(
            """
            match (n:NonEqPyNode)
            where n.id > 5
            return n.id AS id
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 5
        assert results[0] == {"id": 6}
        assert results[4] == {"id": 10}

    @pytest.mark.asyncio
    async def test_filter_pass_down_inline_properties_take_precedence_over_where(self):
        """Test that inline properties take precedence over WHERE."""
        await Runner(
            """
            CREATE VIRTUAL (:PrecedencePyNode) AS {
                return coalesce($id, 0) AS id
            }
            """
        ).run()

        runner = Runner(
            """
            match (n:PrecedencePyNode {id: 10})
            where n.id = 10
            return n.id AS id
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"id": 10}

    @pytest.mark.asyncio
    async def test_filter_pass_down_for_virtual_relationship(self):
        """Test that filter pass-down works for virtual relationships."""
        await Runner(
            """
            CREATE VIRTUAL (:RelPyPerson) AS {
                unwind [
                    {id: 1, name: 'Alice'},
                    {id: 2, name: 'Bob'},
                    {id: 3, name: 'Charlie'}
                ] as record
                return record.id AS id, record.name AS name
            }
            """
        ).run()
        await Runner(
            """
            CREATE VIRTUAL (:RelPyPerson)-[:REL_PY_KNOWS]-(:RelPyPerson) AS {
                unwind [
                    {left_id: 1, right_id: 2, since: coalesce($since, 2020)},
                    {left_id: 2, right_id: 3, since: coalesce($since, 2021)}
                ] as record
                return record.left_id AS left_id, record.right_id AS right_id, record.since AS since
            }
            """
        ).run()

        runner = Runner(
            """
            match (a:RelPyPerson)-[r:REL_PY_KNOWS {since: 2020}]->(b:RelPyPerson)
            return a.name AS from, b.name AS to, r.since AS since
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"from": "Alice", "to": "Bob", "since": 2020}
        assert results[1] == {"from": "Bob", "to": "Charlie", "since": 2020}

    @pytest.mark.asyncio
    async def test_filter_pass_down_with_where_and_mixed_and_non_equality(self):
        """Test mixed equality + non-equality in WHERE; only equality is extracted."""
        await Runner(
            """
            CREATE VIRTUAL (:MixedWherePyNode) AS {
                unwind range(1, 20) as i
                return coalesce($category, 'all') as category, i AS id
            }
            """
        ).run()

        runner = Runner(
            """
            match (n:MixedWherePyNode)
            where n.category = 'special' and n.id > 15
            return n.category AS category, n.id AS id
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 5
        for r in results:
            assert r["category"] == "special"
            assert r["id"] > 15

    @pytest.mark.asyncio
    async def test_filter_pass_down_with_args_map_access(self):
        """Test that $args resolves to the full args map for $args.key lookups."""
        await Runner(
            """
            CREATE VIRTUAL (:ArgsMapPyNode) AS {
                return coalesce($args.id, 0) AS id
            }
            """
        ).run()

        runner = Runner(
            """
            match (n:ArgsMapPyNode {id: 123})
            return n.id AS id
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"id": 123}

    @pytest.mark.asyncio
    async def test_filter_pass_down_with_where_or_does_not_extract_predicates(self):
        """Test that OR predicates are NOT extracted (could match either side)."""
        await Runner(
            """
            CREATE VIRTUAL (:OrWherePyNode) AS {
                unwind [{id: 1}, {id: 2}, {id: 3}] as record
                return record.id AS id
            }
            """
        ).run()

        runner = Runner(
            """
            match (n:OrWherePyNode)
            where n.id = 1 or n.id = 3
            return n.id AS id
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"id": 1}
        assert results[1] == {"id": 3}

    @pytest.mark.asyncio
    async def test_virtual_node_with_dynamic_api_filtering_via_parameter_pass_down(self):
        """Test a virtual node that loads from a real API with $-parameter in the URL."""
        await Runner(
            """
            CREATE VIRTUAL (:PyTodo) AS {
                load json from f"https://jsonplaceholder.typicode.com/todos/{coalesce($id, 1)}" as todo
                return todo.id AS id, todo.title AS title, todo.completed AS completed, todo.userId AS userId
            }
            """
        ).run()

        runner = Runner(
            """
            match (t:PyTodo {id: 3})
            return t.id AS id, t.title AS title, t.completed AS completed, t.userId AS userId
            """
        )
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0]["id"] == 3
        assert isinstance(results[0]["title"], str)
        assert isinstance(results[0]["completed"], bool)
        assert isinstance(results[0]["userId"], int)


class TestMultiStatement:
    """Test cases for multi-statement support."""

    @pytest.mark.asyncio
    async def test_multi_statement_with_create_and_match(self):
        runner = Runner("""
            CREATE VIRTUAL (:PyMultiStmtPerson) AS {
                unwind [
                    {id: 1, name: 'Alice'},
                    {id: 2, name: 'Bob'}
                ] as record
                RETURN record.id as id, record.name as name
            };
            MATCH (n:PyMultiStmtPerson) RETURN n.name AS name
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"name": "Alice"}
        assert results[1] == {"name": "Bob"}

    @pytest.mark.asyncio
    async def test_multi_statement_with_multiple_creates_and_match(self):
        runner = Runner("""
            CREATE VIRTUAL (:PyMultiCity) AS {
                unwind [
                    {id: 1, name: 'NYC'},
                    {id: 2, name: 'LA'}
                ] as record
                RETURN record.id as id, record.name as name
            };
            CREATE VIRTUAL (:PyMultiCity)-[:PY_MULTI_ROUTE]-(:PyMultiCity) AS {
                unwind [
                    {left_id: 1, right_id: 2}
                ] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            };
            MATCH (a:PyMultiCity)-[:PY_MULTI_ROUTE]->(b:PyMultiCity)
            RETURN a.name AS origin, b.name AS destination
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"origin": "NYC", "destination": "LA"}

    @pytest.mark.asyncio
    async def test_multi_statement_with_only_create_statements(self):
        runner = Runner("""
            CREATE VIRTUAL (:PyMultiOnlyA) AS {
                unwind [{id: 1, name: 'A'}] as record
                RETURN record.id as id, record.name as name
            };
            CREATE VIRTUAL (:PyMultiOnlyB) AS {
                unwind [{id: 1, name: 'B'}] as record
                RETURN record.id as id, record.name as name
            }
        """)
        await runner.run()
        assert len(runner.results) == 0

        match_a = Runner("MATCH (n:PyMultiOnlyA) RETURN n.name AS name")
        await match_a.run()
        assert len(match_a.results) == 1
        assert match_a.results[0] == {"name": "A"}

        match_b = Runner("MATCH (n:PyMultiOnlyB) RETURN n.name AS name")
        await match_b.run()
        assert len(match_b.results) == 1
        assert match_b.results[0] == {"name": "B"}

    def test_multi_statement_rejects_retrieval_before_last(self):
        with pytest.raises(ValueError, match="Only CREATE, DELETE, DROP, REFRESH, LET, UPDATE, and MERGE"):
            Runner("""
                RETURN 1 AS x;
                CREATE VIRTUAL (:PyShouldFail) AS {
                    RETURN 1 AS id
                }
            """)

    def test_multi_statement_rejects_match_before_last(self):
        with pytest.raises(ValueError):
            Runner("""
                MATCH (n:Foo) RETURN n;
                CREATE VIRTUAL (:PyShouldFail2) AS {
                    RETURN 1 AS id
                }
            """)

    @pytest.mark.asyncio
    async def test_multi_statement_with_trailing_semicolon(self):
        runner = Runner("""
            CREATE VIRTUAL (:PyTrailingSemiNode) AS {
                RETURN 1 AS id
            };
        """)
        await runner.run()
        assert len(runner.results) == 0

    @pytest.mark.asyncio
    async def test_single_statement_still_works_no_semicolons(self):
        runner = Runner("RETURN 1 + 2 AS sum")
        await runner.run()
        assert len(runner.results) == 1
        assert runner.results[0] == {"sum": 3}

    @pytest.mark.asyncio
    async def test_semicolon_inside_string_is_not_a_delimiter(self):
        runner = Runner('RETURN "hello; world" AS msg')
        await runner.run()
        assert len(runner.results) == 1
        assert runner.results[0] == {"msg": "hello; world"}

    @pytest.mark.asyncio
    async def test_semicolon_inside_sub_query_braces_is_not_a_delimiter(self):
        runner = Runner("""
            CREATE VIRTUAL (:PyBraceTestNode) AS {
                RETURN 1 AS id
            };
            MATCH (n:PyBraceTestNode) RETURN n.id AS id
        """)
        await runner.run()
        assert len(runner.results) == 1
        assert runner.results[0] == {"id": 1}

    @pytest.mark.asyncio
    async def test_multi_statement_with_delete_and_create(self):
        await Runner("""
            CREATE VIRTUAL (:PyDelCreateOld) AS {
                RETURN 1 AS id, 'old' AS name
            }
        """).run()

        runner = Runner("""
            DELETE VIRTUAL (:PyDelCreateOld);
            CREATE VIRTUAL (:PyDelCreateNew) AS {
                RETURN 1 AS id, 'new' AS name
            };
            MATCH (n:PyDelCreateNew) RETURN n.name AS name
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"name": "new"}


class TestMetadata:
    """Test cases for Runner metadata."""

    @pytest.mark.asyncio
    async def test_metadata_for_simple_return_query(self):
        runner = Runner("RETURN 1 AS x")
        await runner.run()
        meta = runner.metadata
        assert meta.virtual_nodes_created == 0
        assert meta.virtual_relationships_created == 0
        assert meta.virtual_nodes_deleted == 0
        assert meta.virtual_relationships_deleted == 0

    def test_metadata_for_single_create_node(self):
        runner = Runner("""
            CREATE VIRTUAL (:PyMetaTestNode) AS {
                RETURN 1 AS id
            }
        """)
        meta = runner.metadata
        assert meta.virtual_nodes_created == 1
        assert meta.virtual_relationships_created == 0
        assert meta.virtual_nodes_deleted == 0
        assert meta.virtual_relationships_deleted == 0

    def test_metadata_for_create_node_and_relationship(self):
        runner = Runner("""
            CREATE VIRTUAL (:PyMetaNodeA) AS {
                unwind [{id: 1}, {id: 2}] as record
                RETURN record.id AS id
            };
            CREATE VIRTUAL (:PyMetaNodeA)-[:PY_META_REL]-(:PyMetaNodeA) AS {
                unwind [{left_id: 1, right_id: 2}] as record
                RETURN record.left_id AS left_id, record.right_id AS right_id
            }
        """)
        meta = runner.metadata
        assert meta.virtual_nodes_created == 1
        assert meta.virtual_relationships_created == 1
        assert meta.virtual_nodes_deleted == 0
        assert meta.virtual_relationships_deleted == 0

    @pytest.mark.asyncio
    async def test_metadata_for_delete_operations(self):
        await Runner("""
            CREATE VIRTUAL (:PyMetaDelNode) AS {
                RETURN 1 AS id
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:PyMetaDelNode)-[:PY_META_DEL_REL]-(:PyMetaDelNode) AS {
                unwind [{left_id: 1, right_id: 1}] as record
                RETURN record.left_id AS left_id, record.right_id AS right_id
            }
        """).run()

        runner = Runner("""
            DELETE VIRTUAL (:PyMetaDelNode)-[:PY_META_DEL_REL]-(:PyMetaDelNode);
            DELETE VIRTUAL (:PyMetaDelNode)
        """)
        meta = runner.metadata
        assert meta.virtual_nodes_created == 0
        assert meta.virtual_relationships_created == 0
        assert meta.virtual_nodes_deleted == 1
        assert meta.virtual_relationships_deleted == 1

    @pytest.mark.asyncio
    async def test_metadata_for_mixed_create_delete_and_query(self):
        runner = Runner("""
            CREATE VIRTUAL (:PyMetaMixedNode) AS {
                unwind [{id: 1, name: 'X'}, {id: 2, name: 'Y'}] as record
                RETURN record.id AS id, record.name AS name
            };
            CREATE VIRTUAL (:PyMetaMixedNode)-[:PY_META_MIXED_REL]-(:PyMetaMixedNode) AS {
                unwind [{left_id: 1, right_id: 2}] as record
                RETURN record.left_id AS left_id, record.right_id AS right_id
            };
            MATCH (a:PyMetaMixedNode)-[:PY_META_MIXED_REL]->(b:PyMetaMixedNode)
            RETURN a.name AS origin, b.name AS destination
        """)
        await runner.run()
        meta = runner.metadata
        assert meta.virtual_nodes_created == 1
        assert meta.virtual_relationships_created == 1
        assert meta.virtual_nodes_deleted == 0
        assert meta.virtual_relationships_deleted == 0
        assert len(runner.results) == 1
        assert runner.results[0] == {"origin": "X", "destination": "Y"}

    def test_metadata_is_a_copy_and_not_mutable(self):
        runner = Runner("RETURN 1 AS x")
        meta1 = runner.metadata
        meta1.virtual_nodes_created = 999
        meta2 = runner.metadata
        assert meta2.virtual_nodes_created == 0

    def test_metadata_available_before_run(self):
        runner = Runner("""
            CREATE VIRTUAL (:PyMetaBeforeRun) AS {
                RETURN 1 AS id
            }
        """)
        meta = runner.metadata
        assert meta.virtual_nodes_created == 1


class TestStatementInfo:
    """Tests for the structural ``info`` field on RunnerMetadata."""

    def test_simple_return_has_empty_info(self):
        runner = Runner("RETURN 1 AS x")
        info = runner.metadata.info
        assert info is not None
        assert info.node_labels == []
        assert info.relationship_types == []
        assert info.sources == []
        assert info.node_properties == {}
        assert info.relationship_properties == {}

    @pytest.mark.asyncio
    async def test_captures_node_labels_and_properties_from_match(self):
        await Runner("""
            CREATE VIRTUAL (:PyInfoLabelPerson) AS {
                UNWIND [{id: 1, name: 'Alice', age: 30}] AS r
                RETURN r.id AS id, r.name AS name, r.age AS age
            }
        """).run()
        runner = Runner("""
            MATCH (p:PyInfoLabelPerson {name: 'Alice'})
            WHERE p.age > 18
            RETURN p.name AS name
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.node_labels == ["PyInfoLabelPerson"]
        assert info.relationship_types == []
        assert info.node_properties == {
            "PyInfoLabelPerson": ["age", "name"],
        }
        assert info.relationship_properties == {}
        await Runner("DELETE VIRTUAL (:PyInfoLabelPerson)").run()

    @pytest.mark.asyncio
    async def test_captures_relationship_types_and_properties(self):
        await Runner("""
            CREATE VIRTUAL (:PyInfoCity) AS {
                UNWIND [{id: 1, name: 'NYC'}, {id: 2, name: 'LA'}] AS r
                RETURN r.id AS id, r.name AS name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:PyInfoCity)-[:PY_INFO_FLIGHT]-(:PyInfoCity) AS {
                UNWIND [{left_id: 1, right_id: 2, airline: 'X'}] AS r
                RETURN r.left_id AS left_id, r.right_id AS right_id, r.airline AS airline
            }
        """).run()
        runner = Runner("""
            MATCH (a:PyInfoCity)-[r:PY_INFO_FLIGHT]->(b:PyInfoCity)
            RETURN a.name AS origin, b.name AS destination, r.airline AS airline
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.node_labels == ["PyInfoCity"]
        assert info.relationship_types == ["PY_INFO_FLIGHT"]
        assert info.node_properties == {"PyInfoCity": ["name"]}
        assert info.relationship_properties == {"PY_INFO_FLIGHT": ["airline"]}
        await Runner("DELETE VIRTUAL (:PyInfoCity)-[:PY_INFO_FLIGHT]-(:PyInfoCity)").run()
        await Runner("DELETE VIRTUAL (:PyInfoCity)").run()

    def test_captures_sources_from_create_virtual_definitions(self):
        runner = Runner("""
            CREATE VIRTUAL (:PyInfoSrcTodo) AS {
                LOAD JSON FROM "https://example.com/todos" AS todo
                RETURN todo.id AS id, todo.title AS title
            };
            CREATE VIRTUAL (:PyInfoSrcUser) AS {
                LOAD JSON FROM "https://example.com/users" AS user
                RETURN user.id AS id, user.name AS name
            }
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.sources == [
            "https://example.com/todos",
            "https://example.com/users",
        ]
        assert info.node_labels == ["PyInfoSrcTodo", "PyInfoSrcUser"]

    @pytest.mark.asyncio
    async def test_captures_sources_from_registered_virtuals_via_match(self):
        await Runner("""
            CREATE VIRTUAL (:PyInfoRegisteredTodo) AS {
                LOAD JSON FROM "https://example.com/registered-todos" AS todo
                RETURN todo.id AS id, todo.title AS title
            }
        """).run()
        runner = Runner("MATCH (t:PyInfoRegisteredTodo) RETURN t.title AS title")
        info = runner.metadata.info
        assert info is not None
        assert info.node_labels == ["PyInfoRegisteredTodo"]
        assert info.sources == ["https://example.com/registered-todos"]
        assert info.node_properties == {"PyInfoRegisteredTodo": ["title"]}
        await Runner("DELETE VIRTUAL (:PyInfoRegisteredTodo)").run()

    @pytest.mark.asyncio
    async def test_captures_sources_from_registered_relationships_via_match(self):
        await Runner("""
            CREATE VIRTUAL (:PyInfoRegCity) AS {
                LOAD JSON FROM "https://example.com/cities" AS city
                RETURN city.id AS id, city.name AS name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:PyInfoRegCity)-[:PY_INFO_REG_ROUTE]-(:PyInfoRegCity) AS {
                LOAD JSON FROM "https://example.com/routes" AS route
                RETURN route.left_id AS left_id, route.right_id AS right_id
            }
        """).run()
        runner = Runner("""
            MATCH (a:PyInfoRegCity)-[:PY_INFO_REG_ROUTE]->(b:PyInfoRegCity)
            RETURN a.name AS origin, b.name AS destination
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.node_labels == ["PyInfoRegCity"]
        assert info.relationship_types == ["PY_INFO_REG_ROUTE"]
        assert info.sources == [
            "https://example.com/cities",
            "https://example.com/routes",
        ]
        await Runner(
            "DELETE VIRTUAL (:PyInfoRegCity)-[:PY_INFO_REG_ROUTE]-(:PyInfoRegCity)"
        ).run()
        await Runner("DELETE VIRTUAL (:PyInfoRegCity)").run()

    def test_captures_delete_virtual_labels_and_types(self):
        runner = Runner("""
            DELETE VIRTUAL (:PyInfoDelLabel);
            DELETE VIRTUAL (:PyInfoDelLeft)-[:PY_INFO_DEL_TYPE]-(:PyInfoDelRight)
        """)
        meta = runner.metadata
        assert meta.virtual_nodes_deleted == 1
        assert meta.virtual_relationships_deleted == 1
        info = meta.info
        assert info is not None
        assert sorted(info.node_labels) == [
            "PyInfoDelLabel",
            "PyInfoDelLeft",
            "PyInfoDelRight",
        ]
        assert info.relationship_types == ["PY_INFO_DEL_TYPE"]

    @pytest.mark.asyncio
    async def test_captures_ored_labels_and_relationship_types(self):
        await Runner("""
            CREATE VIRTUAL (:PyInfoOrCat) AS {
                UNWIND [{id: 1, name: 'Tom'}] AS r RETURN r.id AS id, r.name AS name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:PyInfoOrDog) AS {
                UNWIND [{id: 2, name: 'Rex'}] AS r RETURN r.id AS id, r.name AS name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:PyInfoOrCat)-[:PY_INFO_OR_CHASES]-(:PyInfoOrDog) AS {
                UNWIND [] AS r RETURN r.left_id AS left_id, r.right_id AS right_id
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:PyInfoOrCat)-[:PY_INFO_OR_PLAYS]-(:PyInfoOrDog) AS {
                UNWIND [] AS r RETURN r.left_id AS left_id, r.right_id AS right_id
            }
        """).run()

        runner = Runner("""
            MATCH (a:PyInfoOrCat|PyInfoOrDog)-[r:PY_INFO_OR_CHASES|PY_INFO_OR_PLAYS]->(b:PyInfoOrCat|PyInfoOrDog)
            RETURN a.name AS x
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.node_labels == ["PyInfoOrCat", "PyInfoOrDog"]
        assert info.relationship_types == ["PY_INFO_OR_CHASES", "PY_INFO_OR_PLAYS"]
        # Property `name` accessed on `a` (labels OrCat|OrDog) should be
        # recorded under both labels.
        assert info.node_properties == {
            "PyInfoOrCat": ["name"],
            "PyInfoOrDog": ["name"],
        }
        await Runner(
            "DELETE VIRTUAL (:PyInfoOrCat)-[:PY_INFO_OR_CHASES]-(:PyInfoOrDog)"
        ).run()
        await Runner(
            "DELETE VIRTUAL (:PyInfoOrCat)-[:PY_INFO_OR_PLAYS]-(:PyInfoOrDog)"
        ).run()
        await Runner("DELETE VIRTUAL (:PyInfoOrCat)").run()
        await Runner("DELETE VIRTUAL (:PyInfoOrDog)").run()

    def test_does_not_include_properties_from_inside_create_virtual(self):
        # The properties in the inner `RETURN r.id AS id, r.name AS name`
        # belong to the virtual definition, not the outer query, and must
        # not surface in node_properties.
        runner = Runner("""
            CREATE VIRTUAL (:PyInfoInnerOnly) AS {
                UNWIND [{id: 1, name: 'A'}] AS r
                RETURN r.id AS id, r.name AS name
            }
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.node_labels == ["PyInfoInnerOnly"]
        assert info.node_properties == {}

    def test_info_is_a_copy(self):
        runner = Runner("""
            CREATE VIRTUAL (:PyInfoCopyNode) AS { RETURN 1 AS id }
        """)
        info1 = runner.metadata.info
        assert info1 is not None
        info1.node_labels.append("Mutated")
        info1.sources.append("http://mutated")
        info1.node_properties["Mutated"] = ["x"]
        from flowquery.parsing.statement_info_crawler import NodeInfo
        info1.nodes["Mutated"] = NodeInfo(properties=["x"], sources=["http://mutated"])
        info2 = runner.metadata.info
        assert info2 is not None
        assert info2.node_labels == ["PyInfoCopyNode"]
        assert info2.sources == []
        assert info2.node_properties == {}
        assert list(info2.nodes.keys()) == ["PyInfoCopyNode"]

    @pytest.mark.asyncio
    async def test_lineage_links_node_label_to_properties_and_sources(self):
        from flowquery.parsing.statement_info_crawler import NodeInfo

        await Runner("""
            CREATE VIRTUAL (:PyLinPerson) AS {
                LOAD JSON FROM "https://example.com/persons" AS p
                RETURN p.id AS id, p.name AS name, p.age AS age
            }
        """).run()

        runner = Runner("""
            MATCH (p:PyLinPerson)
            WHERE p.age > 18
            RETURN p.name AS name
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.nodes == {
            "PyLinPerson": NodeInfo(
                properties=["age", "name"],
                sources=["https://example.com/persons"],
            ),
        }
        assert info.relationships == {}
        # Flat fields stay consistent with the per-entity lineage.
        assert info.sources == ["https://example.com/persons"]
        assert info.node_properties == {"PyLinPerson": ["age", "name"]}

        await Runner("DELETE VIRTUAL (:PyLinPerson)").run()

    @pytest.mark.asyncio
    async def test_lineage_links_relationship_type_to_properties_and_sources(self):
        from flowquery.parsing.statement_info_crawler import (
            NodeInfo,
            RelationshipInfo,
        )

        await Runner("""
            CREATE VIRTUAL (:PyLinCity) AS {
                LOAD JSON FROM "https://example.com/cities" AS c
                RETURN c.id AS id, c.name AS name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:PyLinCity)-[:PY_LIN_FLIGHT]-(:PyLinCity) AS {
                LOAD JSON FROM "https://example.com/flights" AS f
                RETURN f.left_id AS left_id, f.right_id AS right_id, f.airline AS airline
            }
        """).run()

        runner = Runner("""
            MATCH (a:PyLinCity)-[r:PY_LIN_FLIGHT]->(b:PyLinCity)
            RETURN a.name AS origin, b.name AS destination, r.airline AS airline
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.nodes == {
            "PyLinCity": NodeInfo(
                properties=["name"],
                sources=["https://example.com/cities"],
            ),
        }
        assert info.relationships == {
            "PY_LIN_FLIGHT": RelationshipInfo(
                properties=["airline"],
                sources=["https://example.com/flights"],
            ),
        }
        assert info.sources == [
            "https://example.com/cities",
            "https://example.com/flights",
        ]

        await Runner(
            "DELETE VIRTUAL (:PyLinCity)-[:PY_LIN_FLIGHT]-(:PyLinCity)"
        ).run()
        await Runner("DELETE VIRTUAL (:PyLinCity)").run()

    @pytest.mark.asyncio
    async def test_lineage_aggregates_multiple_sources_for_one_relationship_type(self):
        # Same SR_LIKES type backed by two physical relationships with
        # different endpoint labels and different source URLs. The lineage
        # entry for the type should list both sources.
        await Runner("""
            CREATE VIRTUAL (:PyLinPerson2) AS {
                UNWIND [{id: 1, name: 'Alice'}] AS r RETURN r.id AS id, r.name AS name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:PyLinMovie) AS {
                UNWIND [{id: 1, title: 'X'}] AS r RETURN r.id AS id, r.title AS title
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:PyLinFood) AS {
                UNWIND [{id: 1, name: 'Pizza'}] AS r RETURN r.id AS id, r.name AS name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:PyLinPerson2)-[:PY_LIN_LIKES]-(:PyLinMovie) AS {
                LOAD JSON FROM "https://example.com/likes-movies" AS r
                RETURN r.left_id AS left_id, r.right_id AS right_id
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:PyLinPerson2)-[:PY_LIN_LIKES]-(:PyLinFood) AS {
                LOAD JSON FROM "https://example.com/likes-food" AS r
                RETURN r.left_id AS left_id, r.right_id AS right_id
            }
        """).run()

        runner = Runner("""
            MATCH (p:PyLinPerson2)-[:PY_LIN_LIKES]->(x)
            RETURN p.name AS name
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.relationships["PY_LIN_LIKES"].sources == [
            "https://example.com/likes-food",
            "https://example.com/likes-movies",
        ]

        await Runner(
            "DELETE VIRTUAL (:PyLinPerson2)-[:PY_LIN_LIKES]-(:PyLinMovie)"
        ).run()
        await Runner(
            "DELETE VIRTUAL (:PyLinPerson2)-[:PY_LIN_LIKES]-(:PyLinFood)"
        ).run()
        await Runner("DELETE VIRTUAL (:PyLinPerson2)").run()
        await Runner("DELETE VIRTUAL (:PyLinMovie)").run()
        await Runner("DELETE VIRTUAL (:PyLinFood)").run()

    def test_captures_node_properties_from_order_by_attached_to_return(self):
        # ORDER BY clauses attached to a RETURN are stored privately on
        # the Return operation, so the crawler must descend into them
        # explicitly.
        runner = Runner("""
            MATCH (u:PyOrderUser)
            RETURN u.name AS n
            ORDER BY u.age DESC
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.node_properties == {"PyOrderUser": ["age", "name"]}

    def test_captures_node_properties_from_where_attached_to_return(self):
        # WHERE attached to RETURN is also stored privately on the Return
        # operation rather than as an op.next sibling.
        runner = Runner("""
            MATCH (u:PyWhereOnReturnUser)
            RETURN u.name AS n WHERE u.age > 18
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.node_properties == {"PyWhereOnReturnUser": ["age", "name"]}

    def test_captures_node_properties_from_with_clauses(self):
        runner = Runner("""
            MATCH (u:PyWithUser)
            WITH u.team AS t, u.name AS n
            RETURN t AS team, n AS name
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.node_properties == {"PyWithUser": ["name", "team"]}

    def test_captures_literal_values_from_inline_node_properties(self):
        runner = Runner("""
            MATCH (u:PyLitInlineUser {id: 'rick.o', tenant: 'engineering'})
            RETURN u.displayName
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.nodes["PyLitInlineUser"].literal_values == {
            "id": ["rick.o"],
            "tenant": ["engineering"],
        }

    def test_captures_literal_values_from_inline_relationship_properties(self):
        runner = Runner("""
            MATCH (a:PyLitRelLeft)-[:PY_LIT_REL {issuingAuthority: 'ISC2'}]->(b:PyLitRelRight)
            RETURN a, b
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.relationships["PY_LIT_REL"].literal_values == {
            "issuingAuthority": ["ISC2"],
        }

    def test_captures_literal_values_from_where_equality_predicates(self):
        runner = Runner("""
            MATCH (u:PyLitEqUser)
            WHERE u.displayName = 'Richard Davies' AND 'admin' = u.role
            RETURN u
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.nodes["PyLitEqUser"].literal_values == {
            "displayName": ["Richard Davies"],
            "role": ["admin"],
        }

    def test_captures_literal_values_from_where_in_predicates(self):
        runner = Runner("""
            MATCH (u:PyLitInUser)
            WHERE u.id IN ['rick.o', 'helena.i']
            RETURN u
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.nodes["PyLitInUser"].literal_values == {
            "id": ["rick.o", "helena.i"],
        }

    def test_literal_values_combine_inline_and_predicate_without_duplicates(self):
        runner = Runner("""
            MATCH (u:PyLitMergeUser {id: 'rick.o'})
            WHERE u.id = 'rick.o' OR u.id IN ['helena.i', 'rick.o']
            RETURN u.name
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.nodes["PyLitMergeUser"].literal_values == {
            "id": ["rick.o", "helena.i"],
        }

    def test_skips_non_literal_expressions_for_literal_values(self):
        # Non-literal rhs (a Reference bound by an earlier UNWIND) must not
        # be captured into literal_values.
        runner = Runner("""
            UNWIND ['rick.o'] AS pickedId
            MATCH (u:PyLitNonLitUser)
            WHERE u.id = pickedId
            RETURN u
        """)
        info = runner.metadata.info
        assert info is not None
        # u.id is consumed\u2026
        assert info.node_properties == {"PyLitNonLitUser": ["id"]}
        # \u2026but its rhs is a Reference, not a literal.
        assert info.nodes["PyLitNonLitUser"].literal_values == {}

    def test_declared_properties_from_inline_create_virtual(self):
        from flowquery.parsing.statement_info_crawler import DeclaredEntityInfo

        runner = Runner("""
            CREATE VIRTUAL (:PyDeclInline) AS {
                UNWIND [{id: 'a', name: 'A', age: 30}] AS r
                RETURN r.id AS id, r.name AS displayName, r.age AS age
            }
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.declared.nodes == {
            "PyDeclInline": DeclaredEntityInfo(
                properties=["age", "displayName", "id"],
                sources=[],
            ),
        }

    @pytest.mark.asyncio
    async def test_declared_properties_from_registered_virtuals(self):
        from flowquery.parsing.statement_info_crawler import DeclaredEntityInfo

        await Runner("""
            CREATE VIRTUAL (:PyDeclReg) AS {
                LOAD JSON FROM "https://example.com/decl-reg" AS r
                RETURN r.id AS id, r.name AS displayName, r.role AS role
            }
        """).run()

        runner = Runner("""
            MATCH (n:PyDeclReg)
            RETURN n.displayName AS dn
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.nodes["PyDeclReg"].properties == ["displayName"]
        assert info.declared.nodes == {
            "PyDeclReg": DeclaredEntityInfo(
                properties=["displayName", "id", "role"],
                sources=["https://example.com/decl-reg"],
            ),
        }

        await Runner("DELETE VIRTUAL (:PyDeclReg)").run()

    @pytest.mark.asyncio
    async def test_declared_properties_for_relationships(self):
        from flowquery.parsing.statement_info_crawler import DeclaredEntityInfo

        await Runner(
            "CREATE VIRTUAL (:PyDeclLeft) AS { UNWIND [{id: 1}] AS r RETURN r.id AS id }"
        ).run()
        await Runner(
            "CREATE VIRTUAL (:PyDeclRight) AS { UNWIND [{id: 1}] AS r RETURN r.id AS id }"
        ).run()
        await Runner("""
            CREATE VIRTUAL (:PyDeclLeft)-[:PY_DECL_REL]-(:PyDeclRight) AS {
                LOAD JSON FROM "https://example.com/decl-rel" AS r
                RETURN r.left_id AS left_id, r.right_id AS right_id, r.weight AS weight
            }
        """).run()

        runner = Runner("""
            MATCH (a:PyDeclLeft)-[r:PY_DECL_REL]->(b:PyDeclRight)
            RETURN r.weight AS w
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.declared.relationships == {
            "PY_DECL_REL": DeclaredEntityInfo(
                properties=["left_id", "right_id", "weight"],
                sources=["https://example.com/decl-rel"],
            ),
        }

        await Runner(
            "DELETE VIRTUAL (:PyDeclLeft)-[:PY_DECL_REL]-(:PyDeclRight)"
        ).run()
        await Runner("DELETE VIRTUAL (:PyDeclLeft)").run()
        await Runner("DELETE VIRTUAL (:PyDeclRight)").run()

    def test_declared_map_omits_labels_that_have_no_declaration(self):
        # A query that matches an unregistered label has no schema info to
        # surface, so it should not appear in info.declared.
        runner = Runner("""
            MATCH (u:PyDeclMissing)
            RETURN u.name
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.declared.nodes == {}
        assert info.declared.relationships == {}

    def test_clone_preserves_declared_and_literal_values(self):
        from flowquery.parsing.statement_info_crawler import (
            DeclaredEntityInfo,
        )

        runner = Runner("""
            CREATE VIRTUAL (:PyCloneDecl) AS {
                UNWIND [{id: 'x', name: 'X'}] AS r
                RETURN r.id AS id, r.name AS displayName
            }
        """)
        info1 = runner.metadata.info
        assert info1 is not None
        info1.declared.nodes["Mutated"] = DeclaredEntityInfo(
            properties=["m"], sources=[]
        )
        info1.nodes["PyCloneDecl"].literal_values["mut"] = ["m"]

        info2 = runner.metadata.info
        assert info2 is not None
        assert info2.declared.nodes["PyCloneDecl"] == DeclaredEntityInfo(
            properties=["displayName", "id"],
            sources=[],
        )
        assert "Mutated" not in info2.declared.nodes
        assert info2.nodes["PyCloneDecl"].literal_values == {}

    def test_preserves_label_binding_through_with_rebind(self):
        # After ``WITH u``, ``u`` is rebound to a passthrough Expression
        # and a subsequent ``MATCH (u)`` produces a NodeReference with
        # empty labels. Properties accessed on that re-bound ``u`` must
        # still attribute to the original :PyWithRebUser label.
        runner = Runner("""
            MATCH (u:PyWithRebUser)-[:PY_WITH_REB_BASED_IN]->(o:PyWithRebOffice)
            WHERE o.name CONTAINS 'Bergen'
            WITH u
            MATCH (u)<-[:PY_WITH_REB_REPORTS_TO]-(report:PyWithRebUser)
            RETURN u.displayName, u.jobTitle
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.node_properties == {
            "PyWithRebUser": ["displayName", "jobTitle"],
            "PyWithRebOffice": ["name"],
        }
        assert sorted(info.node_labels) == [
            "PyWithRebOffice",
            "PyWithRebUser",
        ]

    def test_with_rebind_recovers_literal_values_via_where_equality(self):
        runner = Runner("""
            MATCH (u:PyWithRebLitUser)
            WITH u
            MATCH (u)
            WHERE u.id = 'rick.o'
            RETURN u.displayName
        """)
        info = runner.metadata.info
        assert info is not None
        assert info.nodes["PyWithRebLitUser"].properties == [
            "displayName",
            "id",
        ]
        assert info.nodes["PyWithRebLitUser"].literal_values == {
            "id": ["rick.o"],
        }


class TestVirtualOrgChart:
    """Tests for the virtual org chart example from the README."""

    @pytest.mark.asyncio
    async def test_virtual_org_chart_example(self):
        """Test creating a virtual org chart and querying it in a single multi-statement query."""
        runner = Runner("""
            CREATE VIRTUAL (:PyOrgEmployee) AS {
                UNWIND [
                    {id: 1, name: 'Sara Chen',       jobTitle: 'CEO',               department: 'Executive',   phone: '+1-555-0100', skills: ['Strategy', 'Leadership', 'Finance']},
                    {id: 2, name: 'Marcus Rivera',   jobTitle: 'VP of Engineering', department: 'Engineering', phone: '+1-555-0201', skills: ['Architecture', 'Cloud', 'Mentoring']},
                    {id: 3, name: 'Priya Patel',     jobTitle: 'VP of Product',     department: 'Product',     phone: '+1-555-0301', skills: ['Roadmapping', 'Analytics', 'UX']},
                    {id: 4, name: 'James Brooks',    jobTitle: 'Senior Engineer',   department: 'Engineering', phone: '+1-555-0202', skills: ['TypeScript', 'Python', 'GraphQL']},
                    {id: 5, name: 'Lin Zhang',       jobTitle: 'Senior Engineer',   department: 'Engineering', phone: '+1-555-0203', skills: ['Rust', 'Systems', 'DevOps']},
                    {id: 6, name: 'Amara Johnson',   jobTitle: 'Product Manager',   department: 'Product',     phone: '+1-555-0302', skills: ['Scrum', 'Data Analysis', 'Stakeholder Mgmt']},
                    {id: 7, name: 'Tomás García',    jobTitle: 'Software Engineer', department: 'Engineering', phone: '+1-555-0204', skills: ['React', 'TypeScript', 'Testing']},
                    {id: 8, name: 'Fatima Al-Sayed', jobTitle: 'Software Engineer', department: 'Engineering', phone: '+1-555-0205', skills: ['Python', 'ML', 'Data Pipelines']}
                ] AS record
                RETURN record.id AS id, record.name AS name, record.jobTitle AS jobTitle,
                       record.department AS department, record.phone AS phone, record.skills AS skills
            };
            CREATE VIRTUAL (:PyOrgEmployee)-[:PY_ORG_REPORTS_TO]-(:PyOrgEmployee) AS {
                UNWIND [
                    {left_id: 2, right_id: 1},
                    {left_id: 3, right_id: 1},
                    {left_id: 4, right_id: 2},
                    {left_id: 5, right_id: 2},
                    {left_id: 6, right_id: 3},
                    {left_id: 7, right_id: 4},
                    {left_id: 8, right_id: 4}
                ] AS record
                RETURN record.left_id AS left_id, record.right_id AS right_id
            };
            MATCH (e:PyOrgEmployee)
            OPTIONAL MATCH (e)-[:PY_ORG_REPORTS_TO]->(mgr:PyOrgEmployee)
            RETURN
                e.name           AS employee,
                e.jobTitle       AS title,
                e.department     AS department,
                e.phone          AS phone,
                e.skills         AS skills,
                mgr.name         AS reportsTo
            ORDER BY e.department, e.name
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 8

        # CEO has no manager
        ceo = next(r for r in results if r["employee"] == "Sara Chen")
        assert ceo["title"] == "CEO"
        assert ceo["department"] == "Executive"
        assert ceo["reportsTo"] is None
        assert ceo["skills"] == ["Strategy", "Leadership", "Finance"]

        # VP of Engineering reports to CEO
        vpe = next(r for r in results if r["employee"] == "Marcus Rivera")
        assert vpe["reportsTo"] == "Sara Chen"

        # Leaf employee
        tomas = next(r for r in results if r["employee"] == "Tomás García")
        assert tomas["reportsTo"] == "James Brooks"
        assert tomas["phone"] == "+1-555-0204"

    @pytest.mark.asyncio
    async def test_virtual_org_chart_direct_reports_query(self):
        """Test querying direct reports from the virtual org chart."""
        runner = Runner("""
            MATCH (dr:PyOrgEmployee)-[:PY_ORG_REPORTS_TO]->(mgr:PyOrgEmployee)
            RETURN mgr.name AS manager, collect(dr.name) AS directReports
            ORDER BY manager
        """)
        await runner.run()
        results = runner.results
        # Only managers with direct reports appear (Sara, Marcus, James, Priya)
        assert len(results) == 4
        sara = next(r for r in results if r["manager"] == "Sara Chen")
        assert "Marcus Rivera" in sara["directReports"]
        assert "Priya Patel" in sara["directReports"]
        marcus = next(r for r in results if r["manager"] == "Marcus Rivera")
        assert "James Brooks" in marcus["directReports"]
        assert "Lin Zhang" in marcus["directReports"]

    @pytest.mark.asyncio
    async def test_virtual_org_chart_management_chain_query(self):
        """Test querying the full management chain from a leaf employee to the CEO."""
        runner = Runner("""
            MATCH (e:PyOrgEmployee)-[:PY_ORG_REPORTS_TO*1..]->(mgr:PyOrgEmployee)
            WHERE e.name = 'Tomás García'
            RETURN e.name AS employee, collect(mgr.name) AS managementChain
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0]["employee"] == "Tomás García"
        assert results[0]["managementChain"] == ["James Brooks", "Marcus Rivera", "Sara Chen"]


class TestLocalFileLoading:
    """Tests for loading data from local files via file:// protocol."""

    @pytest.mark.asyncio
    async def test_load_json_from_local_file(self):
        """Test loading a JSON array from a local file."""
        import json
        import os
        import tempfile

        with tempfile.TemporaryDirectory() as tmpdir:
            file_path = os.path.join(tmpdir, "data.json")
            with open(file_path, "w") as f:
                json.dump([{"id": 1, "name": "Alice"}, {"id": 2, "name": "Bob"}], f)
            file_uri = "file://" + file_path.replace("\\", "/")
            runner = Runner(f'load json from "{file_uri}" as item return item')
            await runner.run()
            results = runner.results
            assert len(results) == 2
            assert results[0] == {"item": {"id": 1, "name": "Alice"}}
            assert results[1] == {"item": {"id": 2, "name": "Bob"}}

    @pytest.mark.asyncio
    async def test_load_json_object_from_local_file(self):
        """Test loading a JSON object from a local file."""
        import json
        import os
        import tempfile

        with tempfile.TemporaryDirectory() as tmpdir:
            file_path = os.path.join(tmpdir, "data.json")
            with open(file_path, "w") as f:
                json.dump({"name": "Alice", "age": 30}, f)
            file_uri = "file://" + file_path.replace("\\", "/")
            runner = Runner(f'load json from "{file_uri}" as data return data.name as name, data.age as age')
            await runner.run()
            results = runner.results
            assert len(results) == 1
            assert results[0] == {"name": "Alice", "age": 30}

    @pytest.mark.asyncio
    async def test_load_text_from_local_file(self):
        """Test loading text content from a local file."""
        import os
        import tempfile

        with tempfile.TemporaryDirectory() as tmpdir:
            file_path = os.path.join(tmpdir, "data.txt")
            with open(file_path, "w") as f:
                f.write("hello world")
            file_uri = "file://" + file_path.replace("\\", "/")
            runner = Runner(f'load text from "{file_uri}" as content return content')
            await runner.run()
            results = runner.results
            assert len(results) == 1
            assert results[0] == {"content": "hello world"}

    @pytest.mark.asyncio
    async def test_load_json_from_nonexistent_local_file_throws_error(self):
        """Test that loading from a nonexistent file raises an error."""
        runner = Runner('load json from "file:///nonexistent/path/data.json" as data return data')
        with pytest.raises(RuntimeError, match="Failed to load data from file:///nonexistent/path/data.json"):
            await runner.run()

    @pytest.mark.asyncio
    async def test_load_json_from_local_file_with_f_string_path(self):
        """Test loading a JSON file using an f-string path."""
        import json
        import os
        import tempfile

        with tempfile.TemporaryDirectory() as tmpdir:
            file_path = os.path.join(tmpdir, "data.json")
            with open(file_path, "w") as f:
                json.dump([{"value": 42}], f)
            dir_uri = "file://" + tmpdir.replace("\\", "/")
            runner = Runner(
                f'with "{dir_uri}" as dir load json from f"{{dir}}/data.json" as item return item.value as value'
            )
            await runner.run()
            results = runner.results
            assert len(results) == 1
            assert results[0] == {"value": 42}


class TestLoadPolicy:
    """Tests for the LOAD security policy."""

    @pytest.fixture(autouse=True)
    def _reset_policy(self):
        yield
        reset_load_policy()

    @pytest.mark.asyncio
    async def test_rejects_non_http_schemes(self):
        runner = Runner('load json from "ftp://example.com/data.json" as d return d')
        with pytest.raises(RuntimeError, match="URL scheme 'ftp:' is not allowed"):
            await runner.run()

    @pytest.mark.asyncio
    async def test_rejects_files_when_disabled(self):
        set_load_policy(LoadPolicy(allow_files=False))
        runner = Runner('load json from "file:///tmp/data.json" as d return d')
        with pytest.raises(RuntimeError, match="Loading local files is disabled"):
            await runner.run()

    @pytest.mark.asyncio
    async def test_confines_files_to_root(self):
        import json
        import os
        import tempfile

        with tempfile.TemporaryDirectory() as root, tempfile.TemporaryDirectory() as outside:
            with open(os.path.join(root, "in.json"), "w") as f:
                json.dump({"ok": True}, f)
            with open(os.path.join(outside, "secret.json"), "w") as f:
                json.dump({"ok": False}, f)
            set_load_policy(LoadPolicy(file_root=root))

            inside = Runner('load json from "file://in.json" as d return d.ok as ok')
            await inside.run()
            assert inside.results == [{"ok": True}]

            traversal = f"file://../{os.path.basename(outside)}/secret.json"
            with pytest.raises(RuntimeError, match="outside the allowed file root"):
                await Runner(f'load json from "{traversal}" as d return d').run()

            absolute = "file://" + os.path.join(outside, "secret.json").replace("\\", "/")
            with pytest.raises(RuntimeError, match="outside the allowed file root"):
                await Runner(f'load json from "{absolute}" as d return d').run()

    @pytest.mark.asyncio
    async def test_validate_url_applies_to_redirects(self):
        from aiohttp import web

        async def start(app):
            app_runner = web.AppRunner(app)
            await app_runner.setup()
            site = web.TCPSite(app_runner, "127.0.0.1", 0)
            await site.start()
            return app_runner, site._server.sockets[0].getsockname()[1]

        async def echo(request):
            return web.json_response({"auth": request.headers.get("Authorization")})

        # A different port is a different origin.
        echo_app = web.Application()
        echo_app.router.add_get("/echo", echo)
        echo_runner, echo_port = await start(echo_app)

        async def data(_request):
            return web.json_response({"ok": True})

        async def redirect(_request):
            raise web.HTTPFound("http://localhost:1/blocked")

        async def cross_origin(_request):
            raise web.HTTPFound(f"http://127.0.0.1:{echo_port}/echo")

        app = web.Application()
        app.router.add_get("/data", data)
        app.router.add_get("/redirect", redirect)
        app.router.add_get("/cross-origin", cross_origin)
        app_runner, port = await start(app)
        try:
            set_load_policy(LoadPolicy(validate_url=lambda url, method: url.host == "127.0.0.1"))
            allowed = Runner(f'load json from "http://127.0.0.1:{port}/data" as d return d.ok as ok')
            await allowed.run()
            assert allowed.results == [{"ok": True}]

            with pytest.raises(RuntimeError, match="http://localhost:1/blocked is not allowed"):
                await Runner(f'load json from "http://127.0.0.1:{port}/redirect" as d return d').run()

            cross_origin_runner = Runner(
                f'load json from "http://127.0.0.1:{port}/cross-origin" '
                "headers { Authorization: 'Bearer secret' } as d return d.auth as auth"
            )
            await cross_origin_runner.run()
            assert cross_origin_runner.results == [{"auth": None}]
        finally:
            await app_runner.cleanup()
            await echo_runner.cleanup()


class TestSubqueryExpressions:
    """Test cases for EXISTS, COUNT, and COLLECT subquery expressions."""

    @pytest.mark.asyncio
    async def test_exists_subquery_with_matching_pattern(self):
        await Runner("""
            CREATE VIRTUAL (:Person) AS {
                unwind [{id: 1, name: 'Alice'}, {id: 2, name: 'Bob'}, {id: 3, name: 'Charlie'}] as record
                RETURN record.id as id, record.name as name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
                unwind [{left_id: 1, right_id: 2}, {left_id: 2, right_id: 3}] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        runner = Runner("""
            MATCH (p:Person)
            WHERE EXISTS {
                MATCH (p)-[:KNOWS]->(:Person)
            }
            RETURN p.name AS name
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"name": "Alice"}
        assert results[1] == {"name": "Bob"}

    @pytest.mark.asyncio
    async def test_not_exists_subquery(self):
        await Runner("""
            CREATE VIRTUAL (:Person) AS {
                unwind [{id: 1, name: 'Alice'}, {id: 2, name: 'Bob'}, {id: 3, name: 'Charlie'}] as record
                RETURN record.id as id, record.name as name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
                unwind [{left_id: 1, right_id: 2}, {left_id: 2, right_id: 3}] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        runner = Runner("""
            MATCH (p:Person)
            WHERE NOT EXISTS {
                MATCH (p)-[:KNOWS]->(:Person)
            }
            RETURN p.name AS name
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"name": "Charlie"}

    @pytest.mark.asyncio
    async def test_exists_subquery_with_inner_where(self):
        await Runner("""
            CREATE VIRTUAL (:Person) AS {
                unwind [{id: 1, name: 'Alice', age: 30}, {id: 2, name: 'Bob', age: 25}, {id: 3, name: 'Charlie', age: 35}] as record
                RETURN record.id as id, record.name as name, record.age as age
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
                unwind [{left_id: 1, right_id: 2}, {left_id: 1, right_id: 3}, {left_id: 2, right_id: 3}] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        runner = Runner("""
            MATCH (p:Person)
            WHERE EXISTS {
                MATCH (p)-[:KNOWS]->(friend:Person)
                WHERE friend.age > 30
            }
            RETURN p.name AS name
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"name": "Alice"}
        assert results[1] == {"name": "Bob"}

    @pytest.mark.asyncio
    async def test_exists_subquery_combined_with_and(self):
        await Runner("""
            CREATE VIRTUAL (:Person) AS {
                unwind [{id: 1, name: 'Alice', age: 30}, {id: 2, name: 'Bob', age: 25}, {id: 3, name: 'Charlie', age: 35}] as record
                RETURN record.id as id, record.name as name, record.age as age
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
                unwind [{left_id: 1, right_id: 2}, {left_id: 2, right_id: 3}] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        runner = Runner("""
            MATCH (p:Person)
            WHERE p.age >= 30 AND EXISTS {
                MATCH (p)-[:KNOWS]->(:Person)
            }
            RETURN p.name AS name
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"name": "Alice"}

    @pytest.mark.asyncio
    async def test_exists_subquery_without_graph_pure_data(self):
        runner = Runner("""
            UNWIND [1, 2, 3, 4, 5] AS n
            WITH n
            WHERE EXISTS {
                UNWIND range(1, n) AS x
                WITH x WHERE x > 3
                RETURN x
            }
            RETURN n
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"n": 4}
        assert results[1] == {"n": 5}

    @pytest.mark.asyncio
    async def test_count_subquery_basic(self):
        await Runner("""
            CREATE VIRTUAL (:Person) AS {
                unwind [{id: 1, name: 'Alice'}, {id: 2, name: 'Bob'}, {id: 3, name: 'Charlie'}] as record
                RETURN record.id as id, record.name as name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
                unwind [{left_id: 1, right_id: 2}, {left_id: 1, right_id: 3}, {left_id: 2, right_id: 3}] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        runner = Runner("""
            MATCH (p:Person)
            WHERE COUNT {
                MATCH (p)-[:KNOWS]->(:Person)
            } > 1
            RETURN p.name AS name
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"name": "Alice"}

    @pytest.mark.asyncio
    async def test_count_subquery_in_return(self):
        await Runner("""
            CREATE VIRTUAL (:Person) AS {
                unwind [{id: 1, name: 'Alice'}, {id: 2, name: 'Bob'}, {id: 3, name: 'Charlie'}] as record
                RETURN record.id as id, record.name as name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
                unwind [{left_id: 1, right_id: 2}, {left_id: 1, right_id: 3}, {left_id: 2, right_id: 3}] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        runner = Runner("""
            MATCH (p:Person)
            RETURN p.name AS name, COUNT {
                MATCH (p)-[:KNOWS]->(:Person)
            } AS friendCount
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"name": "Alice", "friendCount": 2}
        assert results[1] == {"name": "Bob", "friendCount": 1}
        assert results[2] == {"name": "Charlie", "friendCount": 0}

    @pytest.mark.asyncio
    async def test_count_subquery_returns_0_for_empty_result(self):
        runner = Runner("""
            RETURN COUNT {
                UNWIND [] AS x
                RETURN x
            } AS cnt
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"cnt": 0}

    @pytest.mark.asyncio
    async def test_collect_subquery_basic(self):
        await Runner("""
            CREATE VIRTUAL (:Person) AS {
                unwind [{id: 1, name: 'Alice'}, {id: 2, name: 'Bob'}, {id: 3, name: 'Charlie'}] as record
                RETURN record.id as id, record.name as name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
                unwind [{left_id: 1, right_id: 2}, {left_id: 1, right_id: 3}] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        runner = Runner("""
            MATCH (p:Person)
            WHERE p.name = 'Alice'
            RETURN COLLECT {
                MATCH (p)-[:KNOWS]->(friend:Person)
                RETURN friend.name
            } AS friends
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0]["friends"] == ["Bob", "Charlie"]

    @pytest.mark.asyncio
    async def test_collect_subquery_returns_empty_list_for_no_results(self):
        runner = Runner("""
            RETURN COLLECT {
                UNWIND [] AS x
                RETURN x
            } AS items
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 1
        assert results[0] == {"items": []}

    @pytest.mark.asyncio
    async def test_collect_subquery_with_in_operator(self):
        """Test COLLECT subquery used with IN operator."""
        await Runner("""
            CREATE VIRTUAL (:Person) AS {
                unwind [{id: 1, name: 'Alice'}, {id: 2, name: 'Bob'}, {id: 3, name: 'Charlie'}] as record
                RETURN record.id as id, record.name as name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
                unwind [{left_id: 1, right_id: 2}, {left_id: 1, right_id: 3}, {left_id: 2, right_id: 3}] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()

        runner = Runner("""
            MATCH (p:Person)
            WHERE 'Charlie' IN COLLECT {
                MATCH (p)-[:KNOWS]->(friend:Person)
                RETURN friend.name
            }
            RETURN p.name AS name
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"name": "Alice"}
        assert results[1] == {"name": "Bob"}

    @pytest.mark.asyncio
    async def test_exists_as_return_expression(self):
        await Runner("""
            CREATE VIRTUAL (:Person) AS {
                unwind [{id: 1, name: 'Alice'}, {id: 2, name: 'Bob'}, {id: 3, name: 'Charlie'}] as record
                RETURN record.id as id, record.name as name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
                unwind [{left_id: 1, right_id: 2}] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        runner = Runner("""
            MATCH (p:Person)
            RETURN p.name AS name, EXISTS {
                MATCH (p)-[:KNOWS]->(:Person)
            } AS hasFriends
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"name": "Alice", "hasFriends": True}
        assert results[1] == {"name": "Bob", "hasFriends": False}
        assert results[2] == {"name": "Charlie", "hasFriends": False}

    @pytest.mark.asyncio
    async def test_count_subquery_with_bare_pattern(self):
        await Runner("""
            CREATE VIRTUAL (:Person) AS {
                unwind [{id: 1, name: 'Alice'}, {id: 2, name: 'Bob'}, {id: 3, name: 'Charlie'}] as record
                RETURN record.id as id, record.name as name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
                unwind [{left_id: 1, right_id: 2}, {left_id: 1, right_id: 3}, {left_id: 2, right_id: 3}] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        runner = Runner("""
            MATCH (p:Person)
            RETURN p.name AS name, COUNT { (p)-[:KNOWS]->(:Person) } AS friendCount
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"name": "Alice", "friendCount": 2}
        assert results[1] == {"name": "Bob", "friendCount": 1}
        assert results[2] == {"name": "Charlie", "friendCount": 0}

    @pytest.mark.asyncio
    async def test_exists_subquery_with_bare_pattern(self):
        await Runner("""
            CREATE VIRTUAL (:Person) AS {
                unwind [{id: 1, name: 'Alice'}, {id: 2, name: 'Bob'}, {id: 3, name: 'Charlie'}] as record
                RETURN record.id as id, record.name as name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
                unwind [{left_id: 1, right_id: 2}, {left_id: 2, right_id: 3}] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        runner = Runner("""
            MATCH (p:Person)
            WHERE EXISTS { (p)-[:KNOWS]->(:Person) }
            RETURN p.name AS name
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 2
        assert results[0] == {"name": "Alice"}
        assert results[1] == {"name": "Bob"}

    @pytest.mark.asyncio
    async def test_count_bare_pattern_with_inner_where(self):
        await Runner("""
            CREATE VIRTUAL (:Person) AS {
                unwind [{id: 1, name: 'Alice'}, {id: 2, name: 'Bob'}, {id: 3, name: 'Charlie'}] as record
                RETURN record.id as id, record.name as name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
                unwind [{left_id: 1, right_id: 2}, {left_id: 1, right_id: 3}, {left_id: 2, right_id: 3}] as record
                RETURN record.left_id as left_id, record.right_id as right_id
            }
        """).run()
        runner = Runner("""
            MATCH (p:Person)
            RETURN p.name AS name,
                   COUNT { (p)-[:KNOWS]->(friend:Person) WHERE friend.id > 2 } AS cnt
        """)
        await runner.run()
        results = runner.results
        assert len(results) == 3
        assert results[0] == {"name": "Alice", "cnt": 1}
        assert results[1] == {"name": "Bob", "cnt": 1}
        assert results[2] == {"name": "Charlie", "cnt": 0}

    def test_collect_rejects_bare_pattern(self):
        with pytest.raises(ValueError, match="COLLECT subquery must contain a RETURN clause"):
            Runner("""
                MATCH (p:Person)
                RETURN COLLECT { (p)-[:KNOWS]->(:Person) } AS friends
            """)


class TestPredicateFunctions:
    """Test cases for any, all, none, single predicate functions."""

    @pytest.mark.asyncio
    async def test_any_predicate_function(self):
        runner = Runner("RETURN any(n IN [1, 2, 3] WHERE n > 2) AS result")
        await runner.run()
        assert runner.results[0] == {"result": True}

    @pytest.mark.asyncio
    async def test_any_predicate_function_false(self):
        runner = Runner("RETURN any(n IN [1, 2, 3] WHERE n > 5) AS result")
        await runner.run()
        assert runner.results[0] == {"result": False}

    @pytest.mark.asyncio
    async def test_any_predicate_function_with_empty_list(self):
        runner = Runner("RETURN any(n IN [] WHERE n > 0) AS result")
        await runner.run()
        assert runner.results[0] == {"result": False}

    @pytest.mark.asyncio
    async def test_all_predicate_function(self):
        runner = Runner("RETURN all(n IN [2, 4, 6] WHERE n > 0) AS result")
        await runner.run()
        assert runner.results[0] == {"result": True}

    @pytest.mark.asyncio
    async def test_all_predicate_function_false(self):
        runner = Runner("RETURN all(n IN [1, 2, 3] WHERE n > 1) AS result")
        await runner.run()
        assert runner.results[0] == {"result": False}

    @pytest.mark.asyncio
    async def test_all_predicate_function_with_empty_list(self):
        runner = Runner("RETURN all(n IN [] WHERE n > 0) AS result")
        await runner.run()
        assert runner.results[0] == {"result": True}

    @pytest.mark.asyncio
    async def test_none_predicate_function(self):
        runner = Runner("RETURN none(n IN [1, 2, 3] WHERE n > 5) AS result")
        await runner.run()
        assert runner.results[0] == {"result": True}

    @pytest.mark.asyncio
    async def test_none_predicate_function_false(self):
        runner = Runner("RETURN none(n IN [1, 2, 3] WHERE n > 2) AS result")
        await runner.run()
        assert runner.results[0] == {"result": False}

    @pytest.mark.asyncio
    async def test_single_predicate_function(self):
        runner = Runner("RETURN single(n IN [1, 2, 3] WHERE n > 2) AS result")
        await runner.run()
        assert runner.results[0] == {"result": True}

    @pytest.mark.asyncio
    async def test_single_predicate_function_false_when_multiple_match(self):
        runner = Runner("RETURN single(n IN [1, 2, 3] WHERE n > 1) AS result")
        await runner.run()
        assert runner.results[0] == {"result": False}

    @pytest.mark.asyncio
    async def test_single_predicate_function_false_when_none_match(self):
        runner = Runner("RETURN single(n IN [1, 2, 3] WHERE n > 5) AS result")
        await runner.run()
        assert runner.results[0] == {"result": False}

    @pytest.mark.asyncio
    async def test_any_predicate_in_where_clause(self):
        runner = Runner("""
            UNWIND [[1, 2, 3], [4, 5, 6], [7, 8, 9]] AS nums
            WITH nums WHERE any(n IN nums WHERE n > 7)
            RETURN nums
        """)
        await runner.run()
        assert len(runner.results) == 1
        assert runner.results[0] == {"nums": [7, 8, 9]}

    @pytest.mark.asyncio
    async def test_same_relationship_type_between_different_node_labels(self):
        await Runner("""
            CREATE VIRTUAL (:SRPerson) AS {
                UNWIND [{id: 1, name: 'Alice'}, {id: 2, name: 'Bob'}] AS r
                RETURN r.id AS id, r.name AS name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:SRMovie) AS {
                UNWIND [{id: 1, title: 'Inception'}, {id: 2, title: 'Matrix'}] AS r
                RETURN r.id AS id, r.title AS title
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:SRFood) AS {
                UNWIND [{id: 1, name: 'Pizza'}, {id: 2, name: 'Sushi'}] AS r
                RETURN r.id AS id, r.name AS name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:SRPerson)-[:SR_LIKES]-(:SRMovie) AS {
                UNWIND [{left_id: 1, right_id: 1}, {left_id: 2, right_id: 2}] AS r
                RETURN r.left_id AS left_id, r.right_id AS right_id
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:SRPerson)-[:SR_LIKES]-(:SRFood) AS {
                UNWIND [{left_id: 1, right_id: 2}, {left_id: 2, right_id: 1}] AS r
                RETURN r.left_id AS left_id, r.right_id AS right_id
            }
        """).run()

        # Query movies liked by persons
        movie_runner = Runner("""
            MATCH (p:SRPerson)-[:SR_LIKES]->(m:SRMovie)
            RETURN p.name AS person, m.title AS movie ORDER BY p.name
        """)
        await movie_runner.run()
        assert len(movie_runner.results) == 2
        assert movie_runner.results[0] == {"person": "Alice", "movie": "Inception"}
        assert movie_runner.results[1] == {"person": "Bob", "movie": "Matrix"}

        # Query food liked by persons
        food_runner = Runner("""
            MATCH (p:SRPerson)-[:SR_LIKES]->(f:SRFood)
            RETURN p.name AS person, f.name AS food ORDER BY p.name
        """)
        await food_runner.run()
        assert len(food_runner.results) == 2
        assert food_runner.results[0] == {"person": "Alice", "food": "Sushi"}
        assert food_runner.results[1] == {"person": "Bob", "food": "Pizza"}

    @pytest.mark.asyncio
    async def test_same_relationship_type_matches_both_label_pairs_independently(self):
        # Verify both relationship definitions coexist by querying each separately
        movie_runner = Runner("""
            MATCH (p:SRPerson)-[:SR_LIKES]->(m:SRMovie) RETURN count(p) AS cnt
        """)
        await movie_runner.run()
        assert movie_runner.results[0]["cnt"] == 2

        food_runner = Runner("""
            MATCH (p:SRPerson)-[:SR_LIKES]->(f:SRFood) RETURN count(p) AS cnt
        """)
        await food_runner.run()
        assert food_runner.results[0]["cnt"] == 2

    @pytest.mark.asyncio
    async def test_delete_virtual_same_rel_type_only_removes_specific_label_pair(self):
        await Runner("""
            DELETE VIRTUAL (:SRPerson)-[:SR_LIKES]-(:SRFood)
        """).run()

        # Movie relationship should still work
        movie_runner = Runner("""
            MATCH (p:SRPerson)-[:SR_LIKES]->(m:SRMovie)
            RETURN p.name AS person, m.title AS movie ORDER BY p.name
        """)
        await movie_runner.run()
        assert len(movie_runner.results) == 2
        assert movie_runner.results[0] == {"person": "Alice", "movie": "Inception"}

        # Food relationship should no longer exist
        food_runner = Runner("""
            MATCH (p:SRPerson)-[:SR_LIKES]->(f:SRFood)
            RETURN p.name AS person, f.name AS food
        """)
        with pytest.raises(ValueError):
            await food_runner.run()

        # Cleanup
        await Runner("DELETE VIRTUAL (:SRPerson)-[:SR_LIKES]-(:SRMovie)").run()
        await Runner("DELETE VIRTUAL (:SRPerson)").run()
        await Runner("DELETE VIRTUAL (:SRMovie)").run()
        await Runner("DELETE VIRTUAL (:SRFood)").run()

    @pytest.mark.asyncio
    async def test_schema_with_same_relationship_type_between_different_labels(self):
        await Runner("""
            CREATE VIRTUAL (:SchPerson) AS {
                UNWIND [{id: 1, name: 'Alice'}] AS r RETURN r.id AS id, r.name AS name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:SchMovie) AS {
                UNWIND [{id: 1, title: 'X'}] AS r RETURN r.id AS id, r.title AS title
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:SchFood) AS {
                UNWIND [{id: 1, item: 'Y'}] AS r RETURN r.id AS id, r.item AS item
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:SchPerson)-[:SCH_LIKES]-(:SchMovie) AS {
                UNWIND [{left_id: 1, right_id: 1}] AS r RETURN r.left_id AS left_id, r.right_id AS right_id
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:SchPerson)-[:SCH_LIKES]-(:SchFood) AS {
                UNWIND [{left_id: 1, right_id: 1}] AS r RETURN r.left_id AS left_id, r.right_id AS right_id
            }
        """).run()

        schema_runner = Runner("""
            CALL schema() YIELD kind, label, type, from_label, to_label
            WITH kind, label, type, from_label, to_label
            WHERE type = 'SCH_LIKES'
            RETURN kind, type, from_label, to_label ORDER BY to_label
        """)
        await schema_runner.run()
        assert len(schema_runner.results) == 2
        assert schema_runner.results[0] == {
            "kind": "Relationship", "type": "SCH_LIKES", "from_label": "SchPerson", "to_label": "SchFood"
        }
        assert schema_runner.results[1] == {
            "kind": "Relationship", "type": "SCH_LIKES", "from_label": "SchPerson", "to_label": "SchMovie"
        }

        # Cleanup
        await Runner("DELETE VIRTUAL (:SchPerson)-[:SCH_LIKES]-(:SchMovie)").run()
        await Runner("DELETE VIRTUAL (:SchPerson)-[:SCH_LIKES]-(:SchFood)").run()
        await Runner("DELETE VIRTUAL (:SchPerson)").run()
        await Runner("DELETE VIRTUAL (:SchMovie)").run()
        await Runner("DELETE VIRTUAL (:SchFood)").run()


class TestQuirkFixes:
    """Regression tests for FlowQuery quirks discovered along the way."""

    @pytest.mark.asyncio
    async def test_reserved_keyword_end_works_end_to_end_as_node_variable(self):
        """Bug repro: prior to the parser fix, MATCH (end:KwUser) threw
        "Expected closing parenthesis for node definition"."""
        await Runner("""
            CREATE VIRTUAL (:PyKwUser) AS {
                UNWIND [
                    {id: 1, name: 'Alice'},
                    {id: 2, name: 'Bob'}
                ] AS record
                RETURN record.id AS id, record.name AS name
            }
        """).run()
        match = Runner("""
            MATCH (end:PyKwUser)
            WHERE end.name = 'Alice'
            RETURN end.name AS name
        """)
        await match.run()
        assert len(match.results) == 1
        assert match.results[0] == {"name": "Alice"}

        # Cleanup
        await Runner("DELETE VIRTUAL (:PyKwUser)").run()

    @pytest.mark.asyncio
    async def test_variable_length_path_with_end_node_filter_yields_intermediate_nodes(self):
        """Bug repro: when a *m..n pattern had a property filter on the end node
        (inline {name:'P4'} or WHERE t.name='P4'), the intermediate matches'
        endNode was never populated, so nodes(p) collapsed to
        [startNode, endNode] regardless of how many hops were traversed.
        """
        await Runner("""
            CREATE VIRTUAL (:PyVlpPerson) AS {
                UNWIND [
                    {id: 1, name: 'P1'},
                    {id: 2, name: 'P2'},
                    {id: 3, name: 'P3'},
                    {id: 4, name: 'P4'}
                ] AS record
                RETURN record.id AS id, record.name AS name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:PyVlpPerson)-[:PY_VLP_KNOWS]-(:PyVlpPerson) AS {
                UNWIND [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 3},
                    {left_id: 3, right_id: 4}
                ] AS record
                RETURN record.left_id AS left_id, record.right_id AS right_id
            }
        """).run()

        # Inline property filter on end node — 3-hop path must include all 4 nodes.
        inline_match = Runner("""
            MATCH p=(s:PyVlpPerson {name: 'P1'})-[:PY_VLP_KNOWS*1..3]->(t:PyVlpPerson {name: 'P4'})
            RETURN nodes(p) AS ns
        """)
        await inline_match.run()
        assert len(inline_match.results) == 1
        inline_names = [n["name"] for n in inline_match.results[0]["ns"]]
        assert inline_names == ["P1", "P2", "P3", "P4"]

        # Equivalent WHERE filter — same expectation.
        where_match = Runner("""
            MATCH p=(s:PyVlpPerson)-[:PY_VLP_KNOWS*1..3]->(t:PyVlpPerson)
            WHERE s.name = 'P1' AND t.name = 'P4'
            RETURN nodes(p) AS ns
        """)
        await where_match.run()
        assert len(where_match.results) == 1
        where_names = [n["name"] for n in where_match.results[0]["ns"]]
        assert where_names == ["P1", "P2", "P3", "P4"]

        # Cleanup
        await Runner("DELETE VIRTUAL (:PyVlpPerson)-[:PY_VLP_KNOWS]-(:PyVlpPerson)").run()
        await Runner("DELETE VIRTUAL (:PyVlpPerson)").run()

    @pytest.mark.asyncio
    async def test_length_returns_relationship_count_in_path(self):
        """length(path) should return the number of relationships in the path."""
        await Runner("""
            CREATE VIRTUAL (:PyLenPerson) AS {
                UNWIND [
                    {id: 1, name: 'P1'},
                    {id: 2, name: 'P2'},
                    {id: 3, name: 'P3'},
                    {id: 4, name: 'P4'}
                ] AS record
                RETURN record.id AS id, record.name AS name
            }
        """).run()
        await Runner("""
            CREATE VIRTUAL (:PyLenPerson)-[:PY_LEN_KNOWS]-(:PyLenPerson) AS {
                UNWIND [
                    {left_id: 1, right_id: 2},
                    {left_id: 2, right_id: 3},
                    {left_id: 3, right_id: 4}
                ] AS record
                RETURN record.left_id AS left_id, record.right_id AS right_id
            }
        """).run()

        # Single-hop path -> length 1.
        single = Runner("""
            MATCH p=(:PyLenPerson {name: 'P1'})-[:PY_LEN_KNOWS]->(:PyLenPerson {name: 'P2'})
            RETURN length(p) AS len
        """)
        await single.run()
        assert len(single.results) == 1
        assert single.results[0] == {"len": 1}

        # 3-hop variable-length path -> length 3.
        multi = Runner("""
            MATCH p=(:PyLenPerson {name: 'P1'})-[:PY_LEN_KNOWS*1..3]->(:PyLenPerson {name: 'P4'})
            RETURN length(p) AS len
        """)
        await multi.run()
        assert len(multi.results) == 1
        assert multi.results[0] == {"len": 3}

        # length(null) -> 0.
        null_case = Runner("RETURN length(null) AS len")
        await null_case.run()
        assert len(null_case.results) == 1
        assert null_case.results[0] == {"len": 0}

        # length() rejects non-array input.
        with pytest.raises(ValueError, match=r"length\(\) expects a path"):
            await Runner("RETURN length(42) AS len").run()

        # Cleanup
        await Runner("DELETE VIRTUAL (:PyLenPerson)-[:PY_LEN_KNOWS]-(:PyLenPerson)").run()
        await Runner("DELETE VIRTUAL (:PyLenPerson)").run()


# ===== STATIC virtual / REFRESH EVERY / DROP VIRTUAL / REFRESH VIRTUAL =====

_py_cache_counter = {"count": 0}
_py_refresh_counter = {"count": 0}


@FunctionDef({
    "description": "Counter generator for STATIC cache test",
    "category": "async",
    "parameters": [],
    "output": {"description": "Yields one record per call", "type": "any"},
})
class _PyStaticCacheCounterGen(AsyncFunction):
    def __init__(self):
        super().__init__("pystaticcachecountergen")
        self._expected_parameter_count = 0

    async def generate(self) -> AsyncIterator:
        _py_cache_counter["count"] += 1
        yield {"id": _py_cache_counter["count"], "name": f"v{_py_cache_counter['count']}"}


@FunctionDef({
    "description": "Counter generator for REFRESH VIRTUAL test",
    "category": "async",
    "parameters": [],
    "output": {"description": "Yields one record per call", "type": "any"},
})
class _PyRefreshCacheCounterGen(AsyncFunction):
    def __init__(self):
        super().__init__("pyrefreshcachecountergen")
        self._expected_parameter_count = 0

    async def generate(self) -> AsyncIterator:
        _py_refresh_counter["count"] += 1
        yield {"id": _py_refresh_counter["count"]}


class TestStaticVirtualCache:
    @pytest.mark.asyncio
    async def test_static_virtual_node_caches_across_queries(self):
        _py_cache_counter["count"] = 0
        await Runner(
            "CREATE STATIC VIRTUAL (:PyCacheTestA) AS "
            "{ CALL pystaticcachecountergen() YIELD id, name RETURN id, name }"
        ).run()
        r1 = Runner("MATCH (n:PyCacheTestA) RETURN n.id AS id")
        await r1.run()
        r2 = Runner("MATCH (n:PyCacheTestA) RETURN n.id AS id")
        await r2.run()
        assert r1.results == r2.results
        assert _py_cache_counter["count"] == 1
        await Runner("DROP VIRTUAL (:PyCacheTestA)").run()

    @pytest.mark.asyncio
    async def test_static_re_create_without_drop_throws(self):
        await Runner(
            "CREATE STATIC VIRTUAL (:PyStaticDup) AS "
            "{ UNWIND [{id:1}] AS r RETURN r.id AS id }"
        ).run()
        with pytest.raises(ValueError, match="already exists"):
            await Runner(
                "CREATE STATIC VIRTUAL (:PyStaticDup) AS "
                "{ UNWIND [{id:2}] AS r RETURN r.id AS id }"
            ).run()
        await Runner("DROP VIRTUAL (:PyStaticDup)").run()

    def test_refresh_every_without_static_throws(self):
        with pytest.raises(ValueError, match="REFRESH EVERY requires STATIC"):
            Runner(
                "CREATE VIRTUAL (:PyNoStatic) AS "
                "{ UNWIND [{id:1}] AS r RETURN r.id AS id } REFRESH EVERY 1 MINUTE"
            )

    @pytest.mark.asyncio
    async def test_refresh_virtual_invalidates_cache(self):
        _py_refresh_counter["count"] = 0
        await Runner(
            "CREATE STATIC VIRTUAL (:PyRefreshTest) AS "
            "{ CALL pyrefreshcachecountergen() YIELD id RETURN id }"
        ).run()
        await Runner("MATCH (n:PyRefreshTest) RETURN n.id AS id").run()
        await Runner("MATCH (n:PyRefreshTest) RETURN n.id AS id").run()
        assert _py_refresh_counter["count"] == 1
        await Runner("REFRESH VIRTUAL (:PyRefreshTest)").run()
        await Runner("MATCH (n:PyRefreshTest) RETURN n.id AS id").run()
        assert _py_refresh_counter["count"] == 2
        await Runner("DROP VIRTUAL (:PyRefreshTest)").run()

    @pytest.mark.asyncio
    async def test_drop_virtual_works_as_alias_for_delete_virtual(self):
        db = Database.get_instance()
        await Runner(
            "CREATE VIRTUAL (:PyDropAlias) AS "
            "{ UNWIND [{id:1}] AS r RETURN r.id AS id }"
        ).run()
        assert db.get_node(Node(None, "PyDropAlias")) is not None
        await Runner("DROP VIRTUAL (:PyDropAlias)").run()
        assert db.get_node(Node(None, "PyDropAlias")) is None

    @pytest.mark.asyncio
    async def test_refresh_every_parses_all_supported_units(self):
        db = Database.get_instance()
        cases = [
            ("SECOND", 1, 1_000),
            ("SECONDS", 30, 30_000),
            ("MINUTE", 1, 60_000),
            ("MINUTES", 5, 300_000),
            ("HOUR", 1, 3_600_000),
            ("HOURS", 2, 7_200_000),
            ("DAY", 1, 86_400_000),
            ("DAYS", 3, 259_200_000),
        ]
        for unit, amount, expected in cases:
            label = f"PyRefreshUnit_{unit}_{amount}"
            await Runner(
                f"CREATE STATIC VIRTUAL (:{label}) AS "
                "{ UNWIND [{id:1}] AS r RETURN r.id AS id } "
                f"REFRESH EVERY {amount} {unit}"
            ).run()
            physical = db.get_node(Node(None, label))
            assert physical is not None
            assert physical.refresh_every_ms == expected
            assert physical.is_static is True
            await Runner(f"DROP VIRTUAL (:{label})").run()

    @pytest.mark.asyncio
    async def test_refresh_every_re_executes_sub_query_after_ttl(self):
        import asyncio

        _py_refresh_counter["count"] = 0
        await Runner(
            "CREATE STATIC VIRTUAL (:PyTtlRefresh) AS "
            "{ CALL pyrefreshcachecountergen() YIELD id RETURN id } "
            "REFRESH EVERY 1 SECOND"
        ).run()

        await Runner("MATCH (n:PyTtlRefresh) RETURN n.id AS id").run()
        await Runner("MATCH (n:PyTtlRefresh) RETURN n.id AS id").run()
        assert _py_refresh_counter["count"] == 1

        await asyncio.sleep(1.1)

        await Runner("MATCH (n:PyTtlRefresh) RETURN n.id AS id").run()
        assert _py_refresh_counter["count"] == 2

        await Runner("DROP VIRTUAL (:PyTtlRefresh)").run()


# ===== STATIC LET / REFRESH BINDING / DROP BINDING =====

_py_let_cache_counter = {"count": 0}
_py_let_refresh_counter = {"count": 0}


@FunctionDef({
    "description": "Counter generator for STATIC LET cache test",
    "category": "async",
    "parameters": [],
    "output": {"description": "Yields one record per call", "type": "any"},
})
class _PyStaticLetCounterGen(AsyncFunction):
    def __init__(self):
        super().__init__("pystaticletcountergen")
        self._expected_parameter_count = 0

    async def generate(self) -> AsyncIterator:
        _py_let_cache_counter["count"] += 1
        yield {"id": _py_let_cache_counter["count"]}


@FunctionDef({
    "description": "Counter generator for REFRESH BINDING test",
    "category": "async",
    "parameters": [],
    "output": {"description": "Yields one record per call", "type": "any"},
})
class _PyRefreshLetCounterGen(AsyncFunction):
    def __init__(self):
        super().__init__("pyrefreshletcountergen")
        self._expected_parameter_count = 0

    async def generate(self) -> AsyncIterator:
        _py_let_refresh_counter["count"] += 1
        yield {"id": _py_let_refresh_counter["count"]}


class TestStaticLetBinding:
    @pytest.mark.asyncio
    async def test_plain_let_subquery_caches_the_result(self):
        _py_let_cache_counter["count"] = 0
        await Runner(
            "LET pyLetCacheA = "
            "{ CALL pystaticletcountergen() YIELD id RETURN id }"
        ).run()
        r1 = Runner("LOAD JSON FROM pyLetCacheA AS x RETURN x.id AS id")
        await r1.run()
        r2 = Runner("LOAD JSON FROM pyLetCacheA AS x RETURN x.id AS id")
        await r2.run()
        assert r1.results == r2.results
        assert _py_let_cache_counter["count"] == 1
        await Runner("DROP BINDING pyLetCacheA").run()

    @pytest.mark.asyncio
    async def test_refreshable_let_re_create_without_drop_throws(self):
        await Runner(
            "LET pyLetDup = { UNWIND [{id:1}] AS r RETURN r.id AS id } "
            "REFRESH EVERY 1 MINUTE"
        ).run()
        with pytest.raises(ValueError, match="already exists"):
            await Runner(
                "LET pyLetDup = { UNWIND [{id:2}] AS r RETURN r.id AS id } "
                "REFRESH EVERY 1 MINUTE"
            ).run()
        await Runner("DROP BINDING pyLetDup").run()

    @pytest.mark.asyncio
    async def test_let_refresh_every_with_expression_rhs_throws(self):
        with pytest.raises(
            ValueError, match="LET REFRESH EVERY requires a sub-query"
        ):
            Runner("LET pyBad = 42 REFRESH EVERY 1 MINUTE")

    @pytest.mark.asyncio
    async def test_refresh_binding_invalidates_cache(self):
        _py_let_refresh_counter["count"] = 0
        await Runner(
            "LET pyLetRefreshTest = "
            "{ CALL pyrefreshletcountergen() YIELD id RETURN id } "
            "REFRESH EVERY 1 MINUTE"
        ).run()
        await Runner("LOAD JSON FROM pyLetRefreshTest AS x RETURN x.id AS id").run()
        await Runner("LOAD JSON FROM pyLetRefreshTest AS x RETURN x.id AS id").run()
        assert _py_let_refresh_counter["count"] == 1
        await Runner("REFRESH BINDING pyLetRefreshTest").run()
        await Runner("LOAD JSON FROM pyLetRefreshTest AS x RETURN x.id AS id").run()
        assert _py_let_refresh_counter["count"] == 2
        await Runner("DROP BINDING pyLetRefreshTest").run()

    @pytest.mark.asyncio
    async def test_drop_binding_removes_binding(self):
        await Runner("LET pyDropMe = 7").run()
        await Runner("DROP BINDING pyDropMe").run()
        with pytest.raises(RuntimeError, match="is not defined"):
            await Runner("LOAD JSON FROM pyDropMe AS x RETURN x").run()

    @pytest.mark.asyncio
    async def test_update_on_refreshable_binding_throws(self):
        await Runner(
            "LET pyRefreshableUpd = { UNWIND [{id:1}] AS r RETURN r.id AS id } "
            "REFRESH EVERY 1 MINUTE"
        ).run()
        with pytest.raises(RuntimeError, match="is refreshable"):
            await Runner("UPDATE pyRefreshableUpd = 9").run()
        await Runner("DROP BINDING pyRefreshableUpd").run()

    @pytest.mark.asyncio
    async def test_merge_on_refreshable_binding_throws(self):
        await Runner(
            "LET pyRefreshableMerge = "
            "{ UNWIND [{id:1}] AS r RETURN r.id AS id } "
            "REFRESH EVERY 1 MINUTE"
        ).run()
        with pytest.raises(RuntimeError, match="is refreshable"):
            await Runner(
                "MERGE INTO pyRefreshableMerge AS t USING [{id:2}] AS s ON id "
                "WHEN MATCHED THEN UPDATE SET .id = s.id"
            ).run()
        await Runner("DROP BINDING pyRefreshableMerge").run()

    @pytest.mark.asyncio
    async def test_let_refresh_every_parses_all_supported_units(self):
        from flowquery.graph.bindings import Bindings

        bindings = Bindings.get_instance()
        cases = [
            ("SECOND", 1, 1_000),
            ("SECONDS", 30, 30_000),
            ("MINUTE", 1, 60_000),
            ("MINUTES", 5, 300_000),
            ("HOUR", 1, 3_600_000),
            ("HOURS", 2, 7_200_000),
            ("DAY", 1, 86_400_000),
            ("DAYS", 3, 259_200_000),
        ]
        for unit, amount, expected in cases:
            name = f"pyLetRefreshUnit_{unit}_{amount}"
            await Runner(
                f"LET {name} = "
                "{ UNWIND [{id:1}] AS r RETURN r.id AS id } "
                f"REFRESH EVERY {amount} {unit}"
            ).run()
            entry = bindings.get_entry(name)
            assert entry is not None
            assert entry.is_refreshable is True
            assert entry.refresh_every_ms == expected
            await Runner(f"DROP BINDING {name}").run()

    @pytest.mark.asyncio
    async def test_let_refresh_every_re_executes_sub_query_after_ttl(self):
        import asyncio

        _py_let_refresh_counter["count"] = 0
        await Runner(
            "LET pyLetTtlRefresh = "
            "{ CALL pyrefreshletcountergen() YIELD id RETURN id } "
            "REFRESH EVERY 1 SECOND"
        ).run()

        await Runner("LOAD JSON FROM pyLetTtlRefresh AS x RETURN x.id AS id").run()
        await Runner("LOAD JSON FROM pyLetTtlRefresh AS x RETURN x.id AS id").run()
        assert _py_let_refresh_counter["count"] == 1

        await asyncio.sleep(1.1)

        await Runner("LOAD JSON FROM pyLetTtlRefresh AS x RETURN x.id AS id").run()
        assert _py_let_refresh_counter["count"] == 2

        await Runner("DROP BINDING pyLetTtlRefresh").run()

    @pytest.mark.asyncio
    async def test_variable_and_label_spelled_like_the_same_keyword(self):
        """A variable and a label spelled like the same keyword (order:Order)."""
        await Runner(
            "CREATE VIRTUAL (:Order) AS { UNWIND [{id: 1, total: 5}] AS r RETURN r.id AS id, r.total AS total }"
        ).run()
        try:
            runner = Runner("MATCH (order:Order) RETURN order.total AS total")
            await runner.run()
            assert runner.results == [{"total": 5}]
        finally:
            await Runner("DELETE VIRTUAL (:Order)").run()
