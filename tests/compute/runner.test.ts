import Runner from "../../src/compute/runner";
import Bindings from "../../src/graph/bindings";
import Database from "../../src/graph/database";
import Node from "../../src/graph/node";
import Relationship from "../../src/graph/relationship";
import AsyncFunction from "../../src/parsing/functions/async_function";
import { FunctionDef } from "../../src/parsing/functions/function_metadata";
import { resetLoadPolicy, setLoadPolicy } from "../../src/parsing/operations/load_policy";

// Test classes for CALL operation tests - defined at module level for Prettier compatibility
@FunctionDef({
    description: "Asynchronous function for testing CALL operation",
    category: "async",
    parameters: [],
    output: { description: "Yields test values", type: "any" },
})
class CallTestFunction extends AsyncFunction {
    constructor() {
        super();
        this._expectedParameterCount = 0;
    }
    public async *generate(): AsyncGenerator<any> {
        yield { result: 1, dummy: "a" };
        yield { result: 2, dummy: "b" };
        yield { result: 3, dummy: "c" };
    }
}

@FunctionDef({
    description: "Asynchronous function for testing CALL operation with no yielded expressions",
    category: "async",
    parameters: [],
    output: { description: "Yields test values", type: "any" },
})
class CallTestFunctionNoObject extends AsyncFunction {
    constructor() {
        super();
        this._expectedParameterCount = 0;
    }
    public async *generate(): AsyncGenerator<any> {
        yield 1;
        yield 2;
        yield 3;
    }
}

test("Test return", async () => {
    const runner = new Runner("return 1 + 2 as sum");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ sum: 3 });
});

test("Test return with multiple expressions", async () => {
    const runner = new Runner("return 1 + 2 as sum, 3 + 4 as sum2");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ sum: 3, sum2: 7 });
});

test("Test unwind and return", async () => {
    const runner = new Runner("unwind [1, 2, 3] as num return num");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ num: 1 });
    expect(results[1]).toEqual({ num: 2 });
    expect(results[2]).toEqual({ num: 3 });
});

describe("Load from URL", () => {
    const http = require("http");
    let server: any;
    let baseUrl = "";

    beforeAll(async () => {
        server = http.createServer((req: any, res: any) => {
            let body = "";
            req.on("data", (chunk: string) => (body += chunk));
            req.on("end", () => {
                res.writeHead(req.method === "POST" ? 201 : 200, {
                    "Content-Type": "application/json",
                });
                const payload =
                    req.method === "POST"
                        ? { ...JSON.parse(body), id: 101 }
                        : [
                              { id: 1, title: "first" },
                              { id: 2, title: "second" },
                          ];
                res.end(JSON.stringify(payload));
            });
        });
        await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    afterAll(async () => {
        await new Promise((resolve) => server.close(resolve));
    });

    test("Test load and return", async () => {
        const runner = new Runner(`load json from "${baseUrl}/todos" as todo return todo`);
        await runner.run();
        const results = runner.results;
        expect(results.length).toBeGreaterThan(0);
    });

    test("Test load with post and return", async () => {
        const runner = new Runner(
            `load json from "${baseUrl}/posts" post {userId: 1} as data return data`
        );
        await runner.run();
        const results = runner.results;
        expect(results.length).toBe(1);
        expect(results[0]).toEqual({ data: { userId: 1, id: 101 } });
    });
});

test("Test aggregated return", async () => {
    const runner = new Runner(
        "unwind [1, 1, 2, 2] as i unwind [1, 2, 3, 4] as j return i, sum(j) as sum"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ i: 1, sum: 20 });
    expect(results[1]).toEqual({ i: 2, sum: 20 });
});

test("Test aggregated return with string", async () => {
    const runner = new Runner(
        'unwind [1, 1, 2, 2] as i unwind ["a", "b", "c", "d"] as j return i, sum(j) as sum'
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ i: 1, sum: "abcdabcd" });
    expect(results[1]).toEqual({ i: 2, sum: "abcdabcd" });
});

test("Test aggregated return with object", async () => {
    const runner = new Runner(
        "unwind [1, 1, 2, 2] as i unwind [1, 2, 3 4] as j return i, {sum: sum(j)} as sum"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ i: 1, sum: { sum: 20 } });
    expect(results[1]).toEqual({ i: 2, sum: { sum: 20 } });
});

test("Test aggregated return with array", async () => {
    const runner = new Runner(
        "unwind [1, 1, 2, 2] as i unwind [1, 2, 3 4] as j return i, [sum(j)] as sum"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ i: 1, sum: [20] });
    expect(results[1]).toEqual({ i: 2, sum: [20] });
});

test("Test aggregated return with multiple aggregates", async () => {
    const runner = new Runner(
        "unwind [1, 1, 2, 2] as i unwind [1, 2, 3, 4] as j return i, sum(j) as sum, avg(j) as avg"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ i: 1, sum: 20, avg: 2.5 });
    expect(results[1]).toEqual({ i: 2, sum: 20, avg: 2.5 });
});

test("Test count", async () => {
    const runner = new Runner(
        "unwind [1, 1, 2, 2] as i unwind [1, 2, 3, 4] as j return i, count(j) as cnt"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ i: 1, cnt: 8 });
    expect(results[1]).toEqual({ i: 2, cnt: 8 });
});

test("Test count distinct", async () => {
    const runner = new Runner(
        `
        unwind [1, 1, 2, 2] as i
        unwind [1, 2, 1, 2] as j
        return i, count(distinct j) as cnt
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ i: 1, cnt: 2 });
    expect(results[1]).toEqual({ i: 2, cnt: 2 });
});

test("Test count with strings", async () => {
    const runner = new Runner(
        `
        unwind ["a", "b", "a", "c"] as s
        return count(s) as cnt
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ cnt: 4 });
});

test("Test count distinct with strings", async () => {
    const runner = new Runner(
        `
        unwind ["a", "b", "a", "c"] as s
        return count(distinct s) as cnt
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ cnt: 3 });
});

test("Test count ignores null values", async () => {
    const runner = new Runner(
        `
        unwind [1, null, 2, null, 3] as x
        return count(x) as cnt
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ cnt: 3 });
});

test("Test count distinct ignores null values", async () => {
    const runner = new Runner(
        `
        unwind [1, null, 1, null, 2] as x
        return count(distinct x) as cnt
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ cnt: 2 });
});

test("Test count over optional match does not count null nodes", async () => {
    await new Runner(`
        CREATE VIRTUAL (:CountUser) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'},
                {id: 3, name: 'Carol'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:CountUser)-[:REPORTS_TO]-(:CountUser) AS {
            unwind [
                {left_id: 2, right_id: 1},
                {left_id: 3, right_id: 1}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    // Alice has two direct reports (Bob, Carol); Bob and Carol have none.
    const match = new Runner(`
        MATCH (person:CountUser)
        OPTIONAL MATCH (report:CountUser)-[:REPORTS_TO]->(person)
        WITH person, count(DISTINCT report) AS directReportCount
        RETURN person.name AS name, directReportCount
        ORDER BY name
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(3);
    expect(results).toEqual([
        { name: "Alice", directReportCount: 2 },
        { name: "Bob", directReportCount: 0 },
        { name: "Carol", directReportCount: 0 },
    ]);
});

test("Test avg with null", async () => {
    const runner = new Runner("return avg(null) as avg");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ avg: null });
});

test("Test sum with null", async () => {
    const runner = new Runner("return sum(null) as sum");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ sum: null });
});

test("Test avg with one value", async () => {
    const runner = new Runner("return avg(1) as avg");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ avg: 1 });
});

test("Test min", async () => {
    const runner = new Runner("unwind [3, 1, 4, 1, 5, 9] as n return min(n) as minimum");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ minimum: 1 });
});

test("Test max", async () => {
    const runner = new Runner("unwind [3, 1, 4, 1, 5, 9] as n return max(n) as maximum");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ maximum: 9 });
});

test("Test min with grouped values", async () => {
    const runner = new Runner(
        "unwind [1, 1, 2, 2] as i unwind [10, 20, 30, 40] as j return i, min(j) as minimum"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ i: 1, minimum: 10 });
    expect(results[1]).toEqual({ i: 2, minimum: 10 });
});

test("Test max with grouped values", async () => {
    const runner = new Runner(
        "unwind [1, 1, 2, 2] as i unwind [10, 20, 30, 40] as j return i, max(j) as maximum"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ i: 1, maximum: 40 });
    expect(results[1]).toEqual({ i: 2, maximum: 40 });
});

test("Test min with null", async () => {
    const runner = new Runner("return min(null) as minimum");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ minimum: null });
});

test("Test max with null", async () => {
    const runner = new Runner("return max(null) as maximum");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ maximum: null });
});

test("Test min with strings", async () => {
    const runner = new Runner('unwind ["cherry", "apple", "banana"] as s return min(s) as minimum');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ minimum: "apple" });
});

test("Test max with strings", async () => {
    const runner = new Runner('unwind ["cherry", "apple", "banana"] as s return max(s) as maximum');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ maximum: "cherry" });
});

test("Test min and max together", async () => {
    const runner = new Runner(
        "unwind [3, 1, 4, 1, 5, 9] as n return min(n) as minimum, max(n) as maximum"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ minimum: 1, maximum: 9 });
});

test("Test with and return", async () => {
    const runner = new Runner("with 1 as a return a");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ a: 1 });
});

test("Test nested aggregate functions", async () => {
    expect(() => {
        new Runner("unwind [1, 2, 3, 4] as i return sum(sum(i)) as sum");
    }).toThrow("Aggregate functions cannot be nested");
});

test("Test with and return with unwind", async () => {
    const runner = new Runner("with [1, 2, 3] as a unwind a as b return b as renamed");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ renamed: 1 });
    expect(results[1]).toEqual({ renamed: 2 });
    expect(results[2]).toEqual({ renamed: 3 });
});

test("Test predicate function", async () => {
    const runner = new Runner("RETURN sum(n in [1, 2, 3] | n where n > 1) as sum");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ sum: 5 });
});

test("Test predicate without where", async () => {
    const runner = new Runner("RETURN sum(n in [1, 2, 3] | n) as sum");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ sum: 6 });
});

test("Test predicate with return expression", async () => {
    const runner = new Runner("RETURN sum(n in [1+2+3, 2, 3] | n^2) as sum");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ sum: 49 });
});

test("Test any predicate function", async () => {
    const runner = new Runner("RETURN any(n IN [1, 2, 3] WHERE n > 2) AS result");
    await runner.run();
    expect(runner.results[0]).toEqual({ result: true });
});

test("Test any predicate function false", async () => {
    const runner = new Runner("RETURN any(n IN [1, 2, 3] WHERE n > 5) AS result");
    await runner.run();
    expect(runner.results[0]).toEqual({ result: false });
});

test("Test any predicate function with empty list", async () => {
    const runner = new Runner("RETURN any(n IN [] WHERE n > 0) AS result");
    await runner.run();
    expect(runner.results[0]).toEqual({ result: false });
});

test("Test all predicate function", async () => {
    const runner = new Runner("RETURN all(n IN [2, 4, 6] WHERE n > 0) AS result");
    await runner.run();
    expect(runner.results[0]).toEqual({ result: true });
});

test("Test all predicate function false", async () => {
    const runner = new Runner("RETURN all(n IN [1, 2, 3] WHERE n > 1) AS result");
    await runner.run();
    expect(runner.results[0]).toEqual({ result: false });
});

test("Test all predicate function with empty list", async () => {
    const runner = new Runner("RETURN all(n IN [] WHERE n > 0) AS result");
    await runner.run();
    expect(runner.results[0]).toEqual({ result: true });
});

test("Test none predicate function", async () => {
    const runner = new Runner("RETURN none(n IN [1, 2, 3] WHERE n > 5) AS result");
    await runner.run();
    expect(runner.results[0]).toEqual({ result: true });
});

test("Test none predicate function false", async () => {
    const runner = new Runner("RETURN none(n IN [1, 2, 3] WHERE n > 2) AS result");
    await runner.run();
    expect(runner.results[0]).toEqual({ result: false });
});

test("Test single predicate function", async () => {
    const runner = new Runner("RETURN single(n IN [1, 2, 3] WHERE n > 2) AS result");
    await runner.run();
    expect(runner.results[0]).toEqual({ result: true });
});

test("Test single predicate function false when multiple match", async () => {
    const runner = new Runner("RETURN single(n IN [1, 2, 3] WHERE n > 1) AS result");
    await runner.run();
    expect(runner.results[0]).toEqual({ result: false });
});

test("Test single predicate function false when none match", async () => {
    const runner = new Runner("RETURN single(n IN [1, 2, 3] WHERE n > 5) AS result");
    await runner.run();
    expect(runner.results[0]).toEqual({ result: false });
});

test("Test any predicate in WHERE clause", async () => {
    const runner = new Runner(`
        UNWIND [[1, 2, 3], [4, 5, 6], [7, 8, 9]] AS nums
        WITH nums WHERE any(n IN nums WHERE n > 7)
        RETURN nums
    `);
    await runner.run();
    expect(runner.results.length).toBe(1);
    expect(runner.results[0]).toEqual({ nums: [7, 8, 9] });
});

test("Test list comprehension with mapping", async () => {
    const runner = new Runner("RETURN [n IN [1, 2, 3] | n * 2] AS doubled");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ doubled: [2, 4, 6] });
});

test("Test list comprehension with WHERE filter", async () => {
    const runner = new Runner("RETURN [n IN [1, 2, 3, 4, 5] WHERE n > 2] AS filtered");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ filtered: [3, 4, 5] });
});

test("Test list comprehension with WHERE and mapping", async () => {
    const runner = new Runner("RETURN [n IN [1, 2, 3, 4] WHERE n > 1 | n ^ 2] AS result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: [4, 9, 16] });
});

test("Test list comprehension identity (no WHERE, no mapping)", async () => {
    const runner = new Runner("RETURN [n IN [10, 20, 30]] AS result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: [10, 20, 30] });
});

test("Test list comprehension with variable reference", async () => {
    const runner = new Runner("WITH [1, 2, 3] AS nums RETURN [n IN nums | n + 10] AS result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: [11, 12, 13] });
});

test("Test list comprehension with property access", async () => {
    const runner = new Runner(
        'WITH [{name: "Alice", age: 30}, {name: "Bob", age: 25}] AS people RETURN [p IN people | p.name] AS names'
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ names: ["Alice", "Bob"] });
});

test("Test list comprehension with function source", async () => {
    const runner = new Runner("RETURN [n IN range(1, 5) WHERE n > 3 | n * 10] AS result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: [40, 50] });
});

test("Test list comprehension with size", async () => {
    const runner = new Runner("RETURN size([n IN [1, 2, 3, 4, 5] WHERE n > 2]) AS count");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ count: 3 });
});

test("Test range function", async () => {
    const runner = new Runner("RETURN range(1, 3) as range");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ range: [1, 2, 3] });
});

test("Test range function with unwind and case", async () => {
    const runner = new Runner(
        "unwind range(1, 3) as num return case when num > 1 then num else null end as ret"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ ret: null });
    expect(results[1]).toEqual({ ret: 2 });
    expect(results[2]).toEqual({ ret: 3 });
});

test("Test case without else returns null when no match", async () => {
    const runner = new Runner(
        "unwind range(1, 3) as num return case when num > 1 then num end as ret"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ ret: null });
    expect(results[1]).toEqual({ ret: 2 });
    expect(results[2]).toEqual({ ret: 3 });
});

test("Test size function", async () => {
    const runner = new Runner("RETURN size([1, 2, 3]) as size");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ size: 3 });
});

test("Test rand and round functions", async () => {
    const runner = new Runner("RETURN round(rand() * 10) as rand");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0].rand).toBeLessThanOrEqual(10);
});

test("Test log function (natural logarithm)", async () => {
    const runner = new Runner("WITH 10 AS n RETURN log(n) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0].result).toBeCloseTo(Math.log(10));
});

test("Test log of 1 is 0", async () => {
    const runner = new Runner("RETURN log(1) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0].result).toBe(0);
});

test("Test log10 function", async () => {
    const runner = new Runner("WITH 1000 AS n RETURN log10(n) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0].result).toBeCloseTo(3);
});

test("Test pow function", async () => {
    const runner = new Runner("WITH 2 AS b, 3 AS e RETURN pow(b, e) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0].result).toBe(8);
});

test("Test pow with fractional exponent (square root)", async () => {
    const runner = new Runner("RETURN pow(9, 0.5) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0].result).toBeCloseTo(3);
});

test("Test log with null returns null", async () => {
    const runner = new Runner("RETURN log(null) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test log10 with null returns null", async () => {
    const runner = new Runner("RETURN log10(null) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test pow with null returns null", async () => {
    const runner = new Runner("RETURN pow(null, 2) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test split function", async () => {
    const runner = new Runner('RETURN split("a,b,c", ",") as split');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ split: ["a", "b", "c"] });
});

test("Test f-string", async () => {
    const runner = new Runner(
        'with range(1,3) as numbers RETURN f"hello {sum(n in numbers | n)}" as f'
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ f: "hello 6" });
});

test("Test aggregated with and return", async () => {
    const runner = new Runner(
        `
        unwind [1, 1, 2, 2] as i
        unwind range(1, 3) as j
        with i, sum(j) as sum
        return i, sum
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ i: 1, sum: 12 });
    expect(results[1]).toEqual({ i: 2, sum: 12 });
});

test("Test unwind null produces zero rows", async () => {
    const runner = new Runner("WITH null AS x UNWIND x AS i RETURN i");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(0);
});

test("Test unwind null in pipeline preserves no rows", async () => {
    const runner = new Runner(
        `
        WITH null AS arr
        UNWIND arr AS i
        UNWIND [1, 2] AS j
        RETURN i, j
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(0);
});

test("Test aggregated with on empty result set", async () => {
    const runner = new Runner(
        `
        unwind [] as i
        unwind [1, 2] as j
        with i, count(j) as cnt
        return i, cnt
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(0);
});

test("Test aggregated with using collect and return", async () => {
    const runner = new Runner(
        `
        unwind [1, 1, 2, 2] as i
        unwind range(1, 3) as j
        with i, collect(j) as collected
        return i, collected
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ i: 1, collected: [1, 2, 3, 1, 2, 3] });
    expect(results[1]).toEqual({ i: 2, collected: [1, 2, 3, 1, 2, 3] });
});

test("Test collect distinct", async () => {
    const runner = new Runner(
        `
        unwind [1, 1, 2, 2] as i
        unwind range(1, 3) as j
        with i, collect(distinct j) as collected
        return i, collected
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ i: 1, collected: [1, 2, 3] });
    expect(results[1]).toEqual({ i: 2, collected: [1, 2, 3] });
});

test("Test collect distinct with associative array", async () => {
    const runner = new Runner(
        `
        unwind [1, 1, 2, 2] as i
        unwind range(1, 3) as j
        with i, collect(distinct {j: j}) as collected
        return i, collected
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ i: 1, collected: [{ j: 1 }, { j: 2 }, { j: 3 }] });
    expect(results[1]).toEqual({ i: 2, collected: [{ j: 1 }, { j: 2 }, { j: 3 }] });
});

test("Test collect ignores null values", async () => {
    const runner = new Runner(
        `
        unwind [1, null, 2, null, 3] as x
        return collect(x) as collected
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ collected: [1, 2, 3] });
});

test("Test collect distinct ignores null values", async () => {
    const runner = new Runner(
        `
        unwind [1, null, 1, null, 2] as x
        return collect(distinct x) as collected
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ collected: [1, 2] });
});

test("Test return distinct", async () => {
    const runner = new Runner(
        `
        unwind [1, 1, 2, 2, 3, 3] as i
        return distinct i
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ i: 1 });
    expect(results[1]).toEqual({ i: 2 });
    expect(results[2]).toEqual({ i: 3 });
});

test("Test return distinct with multiple expressions", async () => {
    const runner = new Runner(
        `
        unwind [1, 1, 2, 2] as i
        unwind [10, 10, 20, 20] as j
        return distinct i, j
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(4);
    expect(results[0]).toEqual({ i: 1, j: 10 });
    expect(results[1]).toEqual({ i: 1, j: 20 });
    expect(results[2]).toEqual({ i: 2, j: 10 });
    expect(results[3]).toEqual({ i: 2, j: 20 });
});

test("Test with distinct", async () => {
    const runner = new Runner(
        `
        unwind [1, 1, 2, 2, 3, 3] as i
        with distinct i as i
        return i
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ i: 1 });
    expect(results[1]).toEqual({ i: 2 });
    expect(results[2]).toEqual({ i: 3 });
});

test("Test with distinct and aggregation", async () => {
    const runner = new Runner(
        `
        unwind [1, 1, 2, 2] as i
        with distinct i as i
        return sum(i) as total
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ total: 3 });
});

test("Test return distinct with strings", async () => {
    const runner = new Runner(
        `
        unwind ["a", "b", "a", "c", "b"] as x
        return distinct x
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ x: "a" });
    expect(results[1]).toEqual({ x: "b" });
    expect(results[2]).toEqual({ x: "c" });
});

test("Test join function", async () => {
    const runner = new Runner('RETURN join(["a", "b", "c"], ",") as join');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ join: "a,b,c" });
});

test("Test join function with empty array", async () => {
    const runner = new Runner('RETURN join([], ",") as join');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ join: "" });
});

test("Test tojson function", async () => {
    const runner = new Runner('RETURN tojson(\'{"a": 1, "b": 2}\') as tojson');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ tojson: { a: 1, b: 2 } });
});

test("Test tojson function with lookup", async () => {
    const runner = new Runner('RETURN tojson(\'{"a": 1, "b": 2}\').a as tojson');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ tojson: 1 });
});

test("Test replace function", async () => {
    const runner = new Runner('RETURN replace("hello", "l", "x") as replace');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ replace: "hexxo" });
});

test("Test string_distance function", async () => {
    const runner = new Runner('RETURN string_distance("kitten", "sitting") as dist');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0].dist).toBeCloseTo(3 / 7, 10);
});

test("Test string_distance function with identical strings", async () => {
    const runner = new Runner('RETURN string_distance("hello", "hello") as dist');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ dist: 0 });
});

test("Test string_distance function with empty string", async () => {
    const runner = new Runner('RETURN string_distance("", "abc") as dist');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ dist: 1 });
});

test("Test string_distance function with both empty strings", async () => {
    const runner = new Runner('RETURN string_distance("", "") as dist');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ dist: 0 });
});

test("Test f-string with escaped braces", async () => {
    const runner = new Runner(
        'with range(1,3) as numbers RETURN f"hello {{sum(n in numbers | n)}}" as f'
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ f: "hello {sum(n in numbers | n)}" });
});

test("Test predicate function with collection from lookup", async () => {
    const runner = new Runner("RETURN sum(n in tojson('{\"a\": [1, 2, 3]}').a | n) as sum");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ sum: 6 });
});

test("Test stringify function", async () => {
    const runner = new Runner("RETURN stringify({a: 1, b: 2}) as stringify");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({
        stringify: '{\n   "a": 1,\n   "b": 2\n}',
    });
});

test("Test toString function with number", async () => {
    const runner = new Runner("RETURN toString(42) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "42" });
});

test("Test toString function with boolean", async () => {
    const runner = new Runner("RETURN toString(true) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "true" });
});

test("Test toString function with object", async () => {
    const runner = new Runner("RETURN toString({a: 1}) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: '{"a":1}' });
});

test("Test toLower function", async () => {
    const runner = new Runner('RETURN toLower("Hello World") as result');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "hello world" });
});

test("Test toLower function with all uppercase", async () => {
    const runner = new Runner('RETURN toLower("FOO BAR") as result');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "foo bar" });
});

test("Test trim function", async () => {
    const runner = new Runner('RETURN trim("  hello  ") as result');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "hello" });
});

test("Test trim function with tabs and newlines", async () => {
    const runner = new Runner('WITH "\tfoo\n" AS s RETURN trim(s) as result');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "foo" });
});

test("Test trim function with no whitespace", async () => {
    const runner = new Runner('RETURN trim("hello") as result');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "hello" });
});

test("Test trim function with empty string", async () => {
    const runner = new Runner('RETURN trim("") as result');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "" });
});

test("Test substring function with start and length", async () => {
    const runner = new Runner('RETURN substring("hello", 1, 3) as result');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "ell" });
});

test("Test substring function with start only", async () => {
    const runner = new Runner('RETURN substring("hello", 2) as result');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "llo" });
});

test("Test substring function with zero start", async () => {
    const runner = new Runner('RETURN substring("hello", 0, 5) as result');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "hello" });
});

test("Test substring function with zero length", async () => {
    const runner = new Runner('RETURN substring("hello", 1, 0) as result');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "" });
});

// --- Null propagation tests ---

test("Test toLower with null returns null", async () => {
    const runner = new Runner("RETURN toLower(null) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test trim with null returns null", async () => {
    const runner = new Runner("RETURN trim(null) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test replace with null returns null", async () => {
    const runner = new Runner("RETURN replace(null, 'a', 'b') as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test substring with null returns null", async () => {
    const runner = new Runner("RETURN substring(null, 0, 3) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test split with null returns null", async () => {
    const runner = new Runner("RETURN split(null, ',') as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test size with null returns null", async () => {
    const runner = new Runner("RETURN size(null) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test round with null returns null", async () => {
    const runner = new Runner("RETURN round(null) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test round with precision", async () => {
    const runner = new Runner(
        "RETURN round(3.14159, 2) AS a, round(3.14159, 3) AS b, round(3.7, 0) AS c, round(2.5, 0) AS d"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ a: 3.14, b: 3.142, c: 4, d: 3 });
});

test("Test round with precision rounds half away from zero", async () => {
    const runner = new Runner(
        "WITH -1.25 AS x, -2.5 AS y RETURN round(1.25, 1) AS a, round(x, 1) AS b, round(y, 0) AS c"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ a: 1.3, b: -1.3, c: -3 });
});

test("Test round with precision and null value returns null", async () => {
    const runner = new Runner("RETURN round(null, 2) AS a, round(3.14159, null) AS b");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ a: null, b: null });
});

test("Test round with non-integer precision throws", async () => {
    const runner = new Runner("RETURN round(3.14159, 1.5) AS result");
    await expect(runner.run()).rejects.toThrow("Invalid precision argument for round function");
});

test("Test join with null returns null", async () => {
    const runner = new Runner("RETURN join(null, ',') as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test string_distance with null returns null", async () => {
    const runner = new Runner("RETURN string_distance(null, 'hello') as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test stringify with null returns null", async () => {
    const runner = new Runner("RETURN stringify(null) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test toJson with null returns null", async () => {
    const runner = new Runner("RETURN tojson(null) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test range with null returns null", async () => {
    const runner = new Runner("RETURN range(null, 5) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test toString with null returns null", async () => {
    const runner = new Runner("RETURN toString(null) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test keys with null returns null", async () => {
    const runner = new Runner("RETURN keys(null) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test associative array with key which is keyword", async () => {
    const runner = new Runner("RETURN {return: 1} as aa");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ aa: { return: 1 } });
});

test("Test lookup which is keyword", async () => {
    const runner = new Runner("RETURN {return: 1}.return as aa");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ aa: 1 });
});

test("Test lookup which is keyword with bracket notation", async () => {
    const runner = new Runner('RETURN {return: 1}["return"] as aa');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ aa: 1 });
});

test("Test return with expression alias which starts with keyword", async () => {
    const runner = new Runner('RETURN 1 as return1, ["hello", "world"] as notes');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ return1: 1, notes: ["hello", "world"] });
});

test("Test lookup missing property returns null", async () => {
    const runner = new Runner("RETURN {a: 1}.b as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: undefined });
});

test("Test lookup missing property bracket notation returns null", async () => {
    const runner = new Runner('RETURN {a: 1}["b"] as result');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: undefined });
});

test("Test lookup missing property with coalesce", async () => {
    const runner = new Runner('RETURN coalesce({a: 1}.b, "default") as result');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "default" });
});

test("Test lookup on null returns null", async () => {
    const runner = new Runner("WITH null as obj RETURN obj.x as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test load which should throw error", async () => {
    const runner = new Runner('load json from "http://non_existing" as data return data');
    runner
        .run()
        .then()
        .catch((e) => {
            expect(e.message).toBe(
                "Failed to load data from http://non_existing. Error: TypeError: fetch failed"
            );
        });
});

test("Test return with where clause", async () => {
    const runner = new Runner("unwind range(1,100) as n with n return n where n >= 20 and n <= 30");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(11);
    expect(results[0]).toEqual({ n: 20 });
    expect(results[10]).toEqual({ n: 30 });
});

test("Test return with where clause and expression alias", async () => {
    const runner = new Runner(
        "unwind range(1,100) as n with n return n as number where n >= 20 and n <= 30"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(11);
    expect(results[0]).toEqual({ number: 20 });
    expect(results[10]).toEqual({ number: 30 });
});

test("Test aggregated return with where clause", async () => {
    const runner = new Runner(
        "unwind range(1,100) as n with n where n >= 20 and n <= 30 return sum(n) as sum"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ sum: 275 });
});

test("Test chained aggregated return with where clause", async () => {
    const runner = new Runner(
        `
        unwind [1, 1, 2, 2] as i
        unwind range(1, 4) as j
        return i, sum(j) as sum
        where i = 1
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ i: 1, sum: 20 });
});

test("Test aggregated WITH with compound any() WHERE clause", async () => {
    const runner = new Runner(
        `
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
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({
        user: "a",
        certs: ["CFA Charterholder", "CAIA Charterholder"],
    });
});

test("Test predicate function with collection from function", async () => {
    const runner = new Runner(
        `
        unwind range(1, 10) as i
        unwind range(1, 10) as j
        return i, sum(j), avg(j), sum(n in collect(j) | n) as sum
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(10);
    expect(results[0]).toEqual({ i: 1, expr1: 55, expr2: 5.5, sum: 55 });
});

test("Test limit", async () => {
    const runner = new Runner(
        `
        unwind range(1, 10) as i
        unwind range(1, 10) as j
        limit 5
        return j
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(50);
});

test("Test limit as last operation", async () => {
    const runner = new Runner(
        `
        unwind range(1, 10) as i
        return i
        limit 5
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(5);
});

test("Test WITH with LIMIT", async () => {
    const runner = new Runner(`
        unwind range(1, 100) as x
        with x limit 5
        return x
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(5);
});

test("Test WITH DISTINCT with LIMIT", async () => {
    const runner = new Runner(`
        unwind [1, 2, 3, 4, 5, 1, 2, 3, 4, 5] as x
        with distinct x limit 3
        return x
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
});

test("Test range lookup", async () => {
    const runner = new Runner(
        `
        with range(1, 10) as numbers
        return
            numbers[:] as subset1,
            numbers[0:3] as subset2,
            numbers[:-2] as subset3
        `
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({
        subset1: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
        subset2: [1, 2, 3],
        subset3: [1, 2, 3, 4, 5, 6, 7, 8],
    });
});

test("Test return -1", async () => {
    const runner = new Runner("return -1 as num");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ num: -1 });
});

test("Unwind range lookup", async () => {
    const runner = new Runner(`
        with range(1,10) as arr
        unwind arr[2:-2] as a
        return a
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(6);
    expect(results[0]).toEqual({ a: 3 });
    expect(results[5]).toEqual({ a: 8 });
});

test("Test range with size", async () => {
    const runner = new Runner(`
        with range(1,10) as data
        return range(0, size(data)-1) as indices
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ indices: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] });
});

test("Test keys function", async () => {
    const runner = new Runner('RETURN keys({name: "Alice", age: 30}) as keys');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ keys: ["name", "age"] });
});

test("Test properties function with map", async () => {
    const runner = new Runner('RETURN properties({name: "Alice", age: 30}) as props');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ props: { name: "Alice", age: 30 } });
});

test("Test properties function with node", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Animal) AS {
            UNWIND [
                {id: 1, name: 'Dog', legs: 4},
                {id: 2, name: 'Cat', legs: 4}
            ] AS record
            RETURN record.id AS id, record.name AS name, record.legs AS legs
        }
    `).run();
    const match = new Runner(`
        MATCH (a:Animal)
        RETURN properties(a) AS props
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ props: { name: "Dog", legs: 4 } });
    expect(results[1]).toEqual({ props: { name: "Cat", legs: 4 } });
});

test("Test properties function with null", async () => {
    const runner = new Runner("RETURN properties(null) as props");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ props: null });
});

test("Test nodes function", async () => {
    await new Runner(`
        CREATE VIRTUAL (:City) AS {
            UNWIND [
                {id: 1, name: 'New York'},
                {id: 2, name: 'Boston'}
            ] AS record
            RETURN record.id AS id, record.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:City)-[:CONNECTED_TO]-(:City) AS {
            UNWIND [
                {left_id: 1, right_id: 2}
            ] AS record
            RETURN record.left_id AS left_id, record.right_id AS right_id
        }
    `).run();
    const match = new Runner(`
        MATCH p=(:City)-[:CONNECTED_TO]-(:City)
        RETURN nodes(p) AS cities
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(1);
    expect(results[0].cities.length).toBe(2);
    expect(results[0].cities[0].id).toBe(1);
    expect(results[0].cities[0].name).toBe("New York");
    expect(results[0].cities[1].id).toBe(2);
    expect(results[0].cities[1].name).toBe("Boston");
});

test("Test relationships function", async () => {
    await new Runner(`
        CREATE VIRTUAL (:City) AS {
            UNWIND [
                {id: 1, name: 'New York'},
                {id: 2, name: 'Boston'}
            ] AS record
            RETURN record.id AS id, record.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:City)-[:CONNECTED_TO]-(:City) AS {
            UNWIND [
                {left_id: 1, right_id: 2, distance: 190}
            ] AS record
            RETURN record.left_id AS left_id, record.right_id AS right_id, record.distance AS distance
        }
    `).run();
    const match = new Runner(`
        MATCH p=(:City)-[:CONNECTED_TO]-(:City)
        RETURN relationships(p) AS rels
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(1);
    expect(results[0].rels.length).toBe(1);
    expect(results[0].rels[0].type).toBe("CONNECTED_TO");
    expect(results[0].rels[0].properties.distance).toBe(190);
});

test("RETURN of a whole node does not leak the internal _label key", async () => {
    await new Runner(`
        CREATE VIRTUAL (:City) AS {
            UNWIND [
                {id: 1, name: 'New York'},
                {id: 2, name: 'Boston'}
            ] AS record
            RETURN record.id AS id, record.name AS name
        }
    `).run();
    const match = new Runner(`
        MATCH (c:City)
        RETURN c
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    for (const row of results) {
        expect(row.c).not.toHaveProperty("_label");
        // The user-facing payload should still expose the data fields.
        expect(row.c).toHaveProperty("id");
        expect(row.c).toHaveProperty("name");
    }
    // `labels()` must still work even though `_label` is hidden from RETURN.
    const labelsMatch = new Runner(`
        MATCH (c:City)
        RETURN labels(c) AS labels
    `);
    await labelsMatch.run();
    expect(labelsMatch.results[0].labels).toEqual(["City"]);
});

test("Test nodes function with null", async () => {
    const runner = new Runner("RETURN nodes(null) as n");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ n: [] });
});

test("Test relationships function with null", async () => {
    const runner = new Runner("RETURN relationships(null) as r");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ r: [] });
});

test("Test type function", async () => {
    const runner = new Runner(`
        RETURN type(123) as type1,
               type("hello") as type2,
               type([1, 2, 3]) as type3,
                type({a: 1, b: 2}) as type4,
                type(null) as type5
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({
        type1: "number",
        type2: "string",
        type3: "array",
        type4: "object",
        type5: "null",
    });
});

test("Test call operation with async function", async () => {
    const runner = new Runner("CALL calltestfunction() YIELD result RETURN result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ result: 1 });
    expect(results[1]).toEqual({ result: 2 });
    expect(results[2]).toEqual({ result: 3 });
});

test("Test call operation with aggregation", async () => {
    const runner = new Runner("CALL calltestfunction() YIELD result RETURN sum(result) as total");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ total: 6 });
});

test("Test call operation as last operation", async () => {
    const runner = new Runner("CALL calltestfunction()");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ result: 1, dummy: "a" });
    expect(results[1]).toEqual({ result: 2, dummy: "b" });
    expect(results[2]).toEqual({ result: 3, dummy: "c" });
});

test("Test call operation as last operation with yield", async () => {
    const runner = new Runner("CALL calltestfunction() YIELD result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ result: 1 });
    expect(results[1]).toEqual({ result: 2 });
    expect(results[2]).toEqual({ result: 3 });
});

test("Test call operation with no yielded expressions", async () => {
    expect(() => {
        const runner = new Runner("CALL calltestfunctionnoobject() RETURN 1");
    }).toThrow("CALL operations must have a YIELD clause unless they are the last operation");
});

test("Test create node operation", async () => {
    const db = Database.getInstance();
    const runner = new Runner(`
        CREATE VIRTUAL (:Person) AS {
            with 1 as x
            RETURN x
        }    
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(0);
    expect(db.getNode(new Node(null, "Person"))).not.toBeNull();
});

test("Test create node and match operations", async () => {
    const create = new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'}
            ] as record
            RETURN record.id as id, record.name as name
        }    
    `);
    await create.run();
    const match = new Runner("MATCH (n:Person) RETURN n");
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0].n).toBeDefined();
    expect(results[0].n.id).toBe(1);
    expect(results[0].n.name).toBe("Person 1");
    expect(results[1].n).toBeDefined();
    expect(results[1].n.id).toBe(2);
    expect(results[1].n.name).toBe("Person 2");
});

test("Test complex match operation", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1', age: 30},
                {id: 2, name: 'Person 2', age: 25},
                {id: 3, name: 'Person 3', age: 35}
            ] as record
            RETURN record.id as id, record.name as name, record.age as age
        }    
    `).run();
    const match = new Runner(`
        MATCH (n:Person)
        WHERE n.age > 29
        RETURN n.name AS name, n.age AS age
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ name: "Person 1", age: 30 });
    expect(results[1]).toEqual({ name: "Person 3", age: 35 });
});

test("Test match", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'}
            ] as record
            RETURN record.id as id, record.name as name
        }    
    `).run();
    const match = new Runner(`
        MATCH (n:Person)
        RETURN n.name AS name
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ name: "Person 1" });
    expect(results[1]).toEqual({ name: "Person 2" });
});

test("Test match with nested join", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'}
            ] as record
            RETURN record.id as id, record.name as name
        }    
    `).run();
    const match = new Runner(`
        MATCH (a:Person), (b:Person)
        WHERE a.id <> b.id
        RETURN a.name AS name1, b.name AS name2
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ name1: "Person 1", name2: "Person 2" });
    expect(results[1]).toEqual({ name1: "Person 2", name2: "Person 1" });
});

test("Test match with graph pattern", async () => {
    await new Runner(`
        CREATE VIRTUAL (:User) AS {
            UNWIND [
                {id: 1, name: 'User 1', manager_id: null},
                {id: 2, name: 'User 2', manager_id: 1},
                {id: 3, name: 'User 3', manager_id: 1},
                {id: 4, name: 'User 4', manager_id: 2}
            ] AS record
            RETURN record.id AS id, record.name AS name, record.manager_id AS manager_id
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:User)-[:MANAGED_BY]-(:User) AS {
            UNWIND [
                {id: 1, manager_id: null},
                {id: 2, manager_id: 1},
                {id: 3, manager_id: 1},
                {id: 4, manager_id: 2}
            ] AS record
            RETURN record.id AS left_id, record.manager_id AS right_id
        }    
    `).run();
    const match = new Runner(`
        MATCH (user:User)-[r:MANAGED_BY]-(manager:User)
        RETURN user.name AS user, manager.name AS manager
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ user: "User 2", manager: "User 1" });
    expect(results[1]).toEqual({ user: "User 3", manager: "User 1" });
    expect(results[2]).toEqual({ user: "User 4", manager: "User 2" });
});

test("Test match with multiple hop graph pattern", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'},
                {id: 3, name: 'Person 3'},
                {id: 4, name: 'Person 4'}
            ] as record
            RETURN record.id as id, record.name as name
        }    
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }    
    `).run();
    const match = new Runner(`
        MATCH (a:Person)-[:KNOWS*]-(c:Person)
        RETURN a.name AS name1, c.name AS name2
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(7);
    // Results are interleaved: each person's zero-hop comes before their multi-hop matches
    // Person 1: zero-hop, then 1-hop to P2, then 2-hop to P3
    expect(results[0]).toEqual({ name1: "Person 1", name2: "Person 1" });
    expect(results[1]).toEqual({ name1: "Person 1", name2: "Person 2" });
    expect(results[2]).toEqual({ name1: "Person 1", name2: "Person 3" });
    // Person 2: zero-hop, then 1-hop to P3
    expect(results[3]).toEqual({ name1: "Person 2", name2: "Person 2" });
    expect(results[4]).toEqual({ name1: "Person 2", name2: "Person 3" });
    // Person 3 and 4: only zero-hop matches
    expect(results[5]).toEqual({ name1: "Person 3", name2: "Person 3" });
    expect(results[6]).toEqual({ name1: "Person 4", name2: "Person 4" });
});

test("Test match with double graph pattern", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'},
                {id: 3, name: 'Person 3'},
                {id: 4, name: 'Person 4'}
            ] as record
            RETURN record.id as id, record.name as name
        }    
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3},
                {left_id: 3, right_id: 4}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }    
    `).run();
    const match = new Runner(`
        MATCH (a:Person)-[:KNOWS]-(b:Person)-[:KNOWS]-(c:Person)
        RETURN a.name AS name1, b.name AS name2, c.name AS name3
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ name1: "Person 1", name2: "Person 2", name3: "Person 3" });
    expect(results[1]).toEqual({ name1: "Person 2", name2: "Person 3", name3: "Person 4" });
});

test("Test match with referenced to previous variable", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'},
                {id: 3, name: 'Person 3'},
                {id: 4, name: 'Person 4'}
            ] as record
            RETURN record.id as id, record.name as name
        }    
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3},
                {left_id: 3, right_id: 4}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }    
    `).run();
    const match = new Runner(`
        MATCH (a:Person)-[:KNOWS]-(b:Person)
        MATCH (b)-[:KNOWS]-(c:Person)
        RETURN a.name AS name1, b.name AS name2, c.name AS name3
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ name1: "Person 1", name2: "Person 2", name3: "Person 3" });
    expect(results[1]).toEqual({ name1: "Person 2", name2: "Person 3", name3: "Person 4" });
});

test("Test match with aggregated with and subsequent match", async () => {
    await new Runner(`
        CREATE VIRTUAL (:User) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'},
                {id: 3, name: 'Carol'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:User)-[:KNOWS]-(:User) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 1, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Project) AS {
            unwind [
                {id: 1, name: 'Project A'},
                {id: 2, name: 'Project B'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:User)-[:WORKS_ON]-(:Project) AS {
            unwind [
                {left_id: 1, right_id: 1},
                {left_id: 1, right_id: 2}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    const match = new Runner(`
        MATCH (u:User)-[:KNOWS]->(s:User)
        WITH u, count(s) as acquaintances
        MATCH (u)-[:WORKS_ON]->(p:Project)
        RETURN u.name as name, acquaintances, collect(p.name) as projects
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({
        name: "Alice",
        acquaintances: 2,
        projects: ["Project A", "Project B"],
    });
});

test("Test match and return full node", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'}
            ] as record
            RETURN record.id as id, record.name as name
        }    
    `).run();
    const match = new Runner(`
        MATCH (n:Person)
        RETURN n
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0].n).toBeDefined();
    expect(results[0].n.id).toBe(1);
    expect(results[0].n.name).toBe("Person 1");
    expect(results[1].n).toBeDefined();
    expect(results[1].n.id).toBe(2);
    expect(results[1].n.name).toBe("Person 2");
});

test("Test return graph pattern", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'}
            ] as record
            RETURN record.id as id, record.name as name
        }    
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, since: "2020-01-01", right_id: 2}
            ] as record
            RETURN record.left_id as left_id, record.since as since, record.right_id as right_id
        }    
    `).run();
    const match = new Runner(`
        MATCH p=(:Person)-[:KNOWS]-(:Person)
        RETURN p AS pattern
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(1);
    expect(results[0].pattern).toBeDefined();
    expect(results[0].pattern.length).toBe(3);
    expect(results[0].pattern[0].id).toBe(1);
    expect(results[0].pattern[1].properties.since).toBe("2020-01-01");
    expect(results[0].pattern[2].id).toBe(2);
});

test("Test circular graph pattern", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'}
            ] as record
            RETURN record.id as id, record.name as name
        }    
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 1}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }    
    `).run();
    const match = new Runner(`
        MATCH p=(:Person)-[:KNOWS]-(:Person)-[:KNOWS]-(:Person)
        RETURN p AS pattern
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0].pattern).toBeDefined();
    expect(results[0].pattern.length).toBe(5);
    expect(results[0].pattern[0].id).toBe(1);
    expect(results[0].pattern[1].id).toBeUndefined();
    expect(results[0].pattern[2].id).toBe(2);
    expect(results[0].pattern[3].id).toBeUndefined();
    expect(results[0].pattern[4].id).toBe(1);
});

test("Test circular graph pattern with variable length should not revisit nodes", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'}
            ] as record
            RETURN record.id as id, record.name as name
        }    
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 1}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }    
    `).run();
    const match = new Runner(`
        MATCH p=(:Person)-[:KNOWS*]-(:Person)
        RETURN p AS pattern
    `);
    await match.run();
    const results = match.results;
    // Circular graph 1↔2: cycles are skipped, only acyclic paths are returned
    expect(results.length).toBe(6);
});

test("Test multi-hop match with min hops constraint *1..", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'},
                {id: 3, name: 'Person 3'},
                {id: 4, name: 'Person 4'}
            ] as record
            RETURN record.id as id, record.name as name
        }    
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3},
                {left_id: 3, right_id: 4}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }    
    `).run();
    const match = new Runner(`
        MATCH (a:Person)-[:KNOWS*1..]->(b:Person)
        RETURN a.name AS name1, b.name AS name2
    `);
    await match.run();
    const results = match.results;
    // *1.. means at least 1 hop, so no zero-hop (self) matches
    // Person 1: 1-hop to P2, 2-hop to P3, 3-hop to P4
    // Person 2: 1-hop to P3, 2-hop to P4
    // Person 3: 1-hop to P4
    // Person 4: no outgoing edges
    expect(results.length).toBe(6);
    expect(results[0]).toEqual({ name1: "Person 1", name2: "Person 2" });
    expect(results[1]).toEqual({ name1: "Person 1", name2: "Person 3" });
    expect(results[2]).toEqual({ name1: "Person 1", name2: "Person 4" });
    expect(results[3]).toEqual({ name1: "Person 2", name2: "Person 3" });
    expect(results[4]).toEqual({ name1: "Person 2", name2: "Person 4" });
    expect(results[5]).toEqual({ name1: "Person 3", name2: "Person 4" });
});

test("Test multi-hop match with min hops constraint *2..", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'},
                {id: 3, name: 'Person 3'},
                {id: 4, name: 'Person 4'}
            ] as record
            RETURN record.id as id, record.name as name
        }    
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3},
                {left_id: 3, right_id: 4}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }    
    `).run();
    const match = new Runner(`
        MATCH (a:Person)-[:KNOWS*2..]->(b:Person)
        RETURN a.name AS name1, b.name AS name2
    `);
    await match.run();
    const results = match.results;
    // *2.. means at least 2 hops
    // Person 1: 2-hop to P3, 3-hop to P4
    // Person 2: 2-hop to P4
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ name1: "Person 1", name2: "Person 3" });
    expect(results[1]).toEqual({ name1: "Person 1", name2: "Person 4" });
    expect(results[2]).toEqual({ name1: "Person 2", name2: "Person 4" });
});

test("Test multi-hop match with variable length relationships", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'},
                {id: 3, name: 'Person 3'},
                {id: 4, name: 'Person 4'}
            ] as record
            RETURN record.id as id, record.name as name
        }    
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3},
                {left_id: 3, right_id: 4}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }    
    `).run();
    const match = new Runner(`
        MATCH (a:Person)-[r:KNOWS*0..3]->(b:Person)
        RETURN a, r, b
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(10);

    // Results are interleaved: each person's zero-hop comes before their multi-hop matches
    // Note: first zero-hop has r=null, subsequent zero-hops may have r=[] or stale value

    // Person 1's results: zero-hop, 1-hop to P2, 2-hop to P3, 3-hop to P4
    expect(results[0].a.id).toBe(1);
    expect(results[0].b.id).toBe(1);
    // First zero-hop has r=null
    expect(results[0].r).toBe(null);

    expect(results[1].a.id).toBe(1);
    expect(results[1].b.id).toBe(2);
    expect(results[2].a.id).toBe(1);
    expect(results[2].b.id).toBe(3);
    expect(results[3].a.id).toBe(1);
    expect(results[3].b.id).toBe(4);

    // Person 2's results: zero-hop, 1-hop to P3, 2-hop to P4
    expect(results[4].a.id).toBe(2);
    expect(results[4].b.id).toBe(2);
    expect(results[5].a.id).toBe(2);
    expect(results[5].b.id).toBe(3);
    expect(results[6].a.id).toBe(2);
    expect(results[6].b.id).toBe(4);

    // Person 3's results: zero-hop, 1-hop to P4
    expect(results[7].a.id).toBe(3);
    expect(results[7].b.id).toBe(3);
    expect(results[8].a.id).toBe(3);
    expect(results[8].b.id).toBe(4);

    // Person 4's result: zero-hop only
    expect(results[9].a.id).toBe(4);
    expect(results[9].b.id).toBe(4);
});

test("Test return match pattern with variable length relationships", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'},
                {id: 3, name: 'Person 3'},
                {id: 4, name: 'Person 4'}
            ] as record
            RETURN record.id as id, record.name as name
        }    
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3},
                {left_id: 3, right_id: 4}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }    
    `).run();
    const match = new Runner(`
        MATCH p=(a:Person)-[:KNOWS*0..3]->(b:Person)
        RETURN p AS pattern
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(10);

    // Index 0: Person 1 zero-hop - pattern = [node1] (single node, no duplicate)
    expect(results[0].pattern.length).toBe(1);
    expect(results[0].pattern[0].id).toBe(1);

    // Index 1: Person 1 -> Person 2 (1-hop): pattern = [node1, rel, node2]
    expect(results[1].pattern.length).toBe(3);
    expect(results[1].pattern[0].id).toBe(1);
    expect(results[1].pattern[1].startNode.id).toBe(1);
    expect(results[1].pattern[1].endNode.id).toBe(2);
    expect(results[1].pattern[2].id).toBe(2);

    // Index 2: Person 1 -> Person 3 (2-hop): pattern length = 5
    expect(results[2].pattern.length).toBe(5);
    expect(results[2].pattern[0].id).toBe(1);

    // Index 3: Person 1 -> Person 4 (3-hop): pattern length = 7
    expect(results[3].pattern.length).toBe(7);
    expect(results[3].pattern[0].id).toBe(1);
    expect(results[3].pattern[6].id).toBe(4);

    // Index 4: Person 2 zero-hop - pattern = [node2] (single node)
    expect(results[4].pattern.length).toBe(1);
    expect(results[4].pattern[0].id).toBe(2);

    // Index 5: Person 2 -> Person 3 (1-hop)
    expect(results[5].pattern.length).toBe(3);

    // Index 6: Person 2 -> Person 4 (2-hop)
    expect(results[6].pattern.length).toBe(5);

    // Index 7: Person 3 zero-hop - pattern = [node3] (single node)
    expect(results[7].pattern.length).toBe(1);
    expect(results[7].pattern[0].id).toBe(3);

    // Index 8: Person 3 -> Person 4 (1-hop)
    expect(results[8].pattern.length).toBe(3);

    // Index 9: Person 4 zero-hop - pattern = [node4] (single node)
    expect(results[9].pattern.length).toBe(1);
    expect(results[9].pattern[0].id).toBe(4);
});

test("Test statement with graph pattern in where clause", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'},
                {id: 3, name: 'Person 3'},
                {id: 4, name: 'Person 4'}
            ] as record
            RETURN record.id as id, record.name as name
        }    
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3},
                {left_id: 3, right_id: 4}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }    
    `).run();
    // Test positive match
    const match = new Runner(`
        MATCH (a:Person), (b:Person)
        WHERE (a)-[:KNOWS]->(b)
        RETURN a.name AS name1, b.name AS name2
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ name1: "Person 1", name2: "Person 2" });
    expect(results[1]).toEqual({ name1: "Person 2", name2: "Person 3" });
    expect(results[2]).toEqual({ name1: "Person 3", name2: "Person 4" });

    // Test negative match
    const nomatch = new Runner(`
        MATCH (a:Person), (b:Person)
        WHERE (a)-[:KNOWS]->(b) <> true
        RETURN a.name AS name1, b.name AS name2
    `);
    await nomatch.run();
    const noresults = nomatch.results;
    expect(noresults.length).toBe(13);
    expect(noresults[0]).toEqual({ name1: "Person 1", name2: "Person 1" });
    expect(noresults[1]).toEqual({ name1: "Person 1", name2: "Person 3" });
    expect(noresults[2]).toEqual({ name1: "Person 1", name2: "Person 4" });
    expect(noresults[3]).toEqual({ name1: "Person 2", name2: "Person 1" });
    expect(noresults[4]).toEqual({ name1: "Person 2", name2: "Person 2" });
    expect(noresults[5]).toEqual({ name1: "Person 2", name2: "Person 4" });
    expect(noresults[6]).toEqual({ name1: "Person 3", name2: "Person 1" });
    expect(noresults[7]).toEqual({ name1: "Person 3", name2: "Person 2" });
    expect(noresults[8]).toEqual({ name1: "Person 3", name2: "Person 3" });
    expect(noresults[9]).toEqual({ name1: "Person 4", name2: "Person 1" });
    expect(noresults[10]).toEqual({ name1: "Person 4", name2: "Person 2" });
    expect(noresults[11]).toEqual({ name1: "Person 4", name2: "Person 3" });
    expect(noresults[12]).toEqual({ name1: "Person 4", name2: "Person 4" });
});

test("Test person who does not know anyone", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'},
                {id: 3, name: 'Person 3'}
            ] as record
            RETURN record.id as id, record.name as name
        }    
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 1}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }    
    `).run();
    const match = new Runner(`
        MATCH (a:Person)
        WHERE NOT (a)-[:KNOWS]->(:Person)
        RETURN a.name AS name
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ name: "Person 3" });
});

test("Test manager chain", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Employee) AS {
            unwind [
                {id: 1, name: 'Employee 1'},
                {id: 2, name: 'Employee 2'},
                {id: 3, name: 'Employee 3'},
                {id: 4, name: 'Employee 4'}
            ] as record
            RETURN record.id as id, record.name as name
        }    
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Employee)-[:MANAGED_BY]-(:Employee) AS {
            unwind [
                {left_id: 2, right_id: 1},
                {left_id: 3, right_id: 2},
                {left_id: 4, right_id: 2}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }    
    `).run();
    const match = new Runner(`
        MATCH p=(e:Employee)-[:MANAGED_BY*]->(m:Employee)
        WHERE NOT (m)-[:MANAGED_BY]->(:Employee)
        RETURN p
    `);
    await match.run();
    const results = match.results;
    // 4 results: includes CEO (Employee 1) with zero-hop match (empty management chain)
    expect(results.length).toBe(4);
});

test("Test equality comparison", async () => {
    const runner = new Runner(`
        unwind range(1,10) as i
        return i=5 as \`isEqual\`, i<>5 as \`isNotEqual\`
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(10);
    for (let index = 0; index < results.length; index++) {
        const result = results[index];
        if (index + 1 === 5) {
            expect(result).toEqual({ isEqual: 1, isNotEqual: 0 });
        } else {
            expect(result).toEqual({ isEqual: 0, isNotEqual: 1 });
        }
    }
});

test("Test match with constraints", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Employee) AS {
            unwind [
                {id: 1, name: 'Employee 1'},
                {id: 2, name: 'Employee 2'},
                {id: 3, name: 'Employee 3'},
                {id: 4, name: 'Employee 4'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    const match = new Runner(`
        match (e:Employee{name:'Employee 1'})
        return e.name as name
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(1);
    expect(results[0].name).toBe("Employee 1");
});

test("Test match with leftward relationship direction", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'},
                {id: 3, name: 'Person 3'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:REPORTS_TO]-(:Person) AS {
            unwind [
                {left_id: 2, right_id: 1},
                {left_id: 3, right_id: 1}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    // Rightward: left_id -> right_id (2->1, 3->1)
    const rightMatch = new Runner(`
        MATCH (a:Person)-[:REPORTS_TO]->(b:Person)
        RETURN a.name AS employee, b.name AS manager
    `);
    await rightMatch.run();
    const rightResults = rightMatch.results;
    expect(rightResults.length).toBe(2);
    expect(rightResults[0]).toEqual({ employee: "Person 2", manager: "Person 1" });
    expect(rightResults[1]).toEqual({ employee: "Person 3", manager: "Person 1" });

    // Leftward: right_id -> left_id (1->2, 1->3) — reverse traversal
    const leftMatch = new Runner(`
        MATCH (m:Person)<-[:REPORTS_TO]-(e:Person)
        RETURN m.name AS manager, e.name AS employee
    `);
    await leftMatch.run();
    const leftResults = leftMatch.results;
    expect(leftResults.length).toBe(2);
    expect(leftResults[0]).toEqual({ manager: "Person 1", employee: "Person 2" });
    expect(leftResults[1]).toEqual({ manager: "Person 1", employee: "Person 3" });
});

test("Test match with leftward direction produces same results as rightward with swapped data", async () => {
    await new Runner(`
        CREATE VIRTUAL (:City) AS {
            unwind [
                {id: 1, name: 'New York'},
                {id: 2, name: 'Boston'},
                {id: 3, name: 'Chicago'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:City)-[:ROUTE]-(:City) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 1, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    // Leftward from destination: find where right_id matches, follow left_id
    const match = new Runner(`
        MATCH (dest:City)<-[:ROUTE]-(origin:City)
        RETURN dest.name AS destination, origin.name AS origin
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ destination: "Boston", origin: "New York" });
    expect(results[1]).toEqual({ destination: "Chicago", origin: "New York" });
});

test("Test match with leftward variable-length relationships", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'},
                {id: 3, name: 'Person 3'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:MANAGES]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    // Leftward variable-length: traverse from right_id to left_id
    // Person 3 can reach Person 2 (1 hop) and Person 1 (2 hops)
    const match = new Runner(`
        MATCH (a:Person)<-[:MANAGES*]-(b:Person)
        RETURN a.name AS name1, b.name AS name2
    `);
    await match.run();
    const results = match.results;
    // Zero-hop results for all 3 persons + multi-hop results
    // Leftward indexes on right_id. find(id) looks up right_id=id, follows left_id.
    // right_id=1: no records → Person 1 zero-hop only
    // right_id=2: record {left_id:1, right_id:2} → Person 2 → Person 1, then recurse find(1) → no more
    // right_id=3: record {left_id:2, right_id:3} → Person 3 → Person 2, then recurse find(2) → Person 1
    expect(results.length).toBe(6);
    // Person 1: zero-hop
    expect(results[0]).toEqual({ name1: "Person 1", name2: "Person 1" });
    // Person 2: zero-hop, then reaches Person 1
    expect(results[1]).toEqual({ name1: "Person 2", name2: "Person 2" });
    expect(results[2]).toEqual({ name1: "Person 2", name2: "Person 1" });
    // Person 3: zero-hop, then reaches Person 2, then Person 1
    expect(results[3]).toEqual({ name1: "Person 3", name2: "Person 3" });
    expect(results[4]).toEqual({ name1: "Person 3", name2: "Person 2" });
    expect(results[5]).toEqual({ name1: "Person 3", name2: "Person 1" });
});

test("Test match with leftward double graph pattern", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'},
                {id: 3, name: 'Person 3'},
                {id: 4, name: 'Person 4'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3},
                {left_id: 3, right_id: 4}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    // Leftward chain: (c)<-[:KNOWS]-(b)<-[:KNOWS]-(a)
    // First rel: find right_id=c, follow left_id to b
    // Second rel: find right_id=b, follow left_id to a
    const match = new Runner(`
        MATCH (c:Person)<-[:KNOWS]-(b:Person)<-[:KNOWS]-(a:Person)
        RETURN a.name AS name1, b.name AS name2, c.name AS name3
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ name1: "Person 1", name2: "Person 2", name3: "Person 3" });
    expect(results[1]).toEqual({ name1: "Person 2", name2: "Person 3", name3: "Person 4" });
});

test("Test optional match with no matching relationship", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'},
                {id: 3, name: 'Person 3'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    // Person 3 has no KNOWS relationship, so OPTIONAL MATCH should return null for friend
    const match = new Runner(`
        MATCH (a:Person)
        OPTIONAL MATCH (a)-[:KNOWS]->(b:Person)
        RETURN a.name AS name, b AS friend
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(3);
    expect(results[0].name).toBe("Person 1");
    expect(results[0].friend).toBeDefined();
    expect(results[0].friend.name).toBe("Person 2");
    expect(results[1].name).toBe("Person 2");
    expect(results[1].friend).toBeNull();
    expect(results[2].name).toBe("Person 3");
    expect(results[2].friend).toBeNull();
});

test("Test optional match property access on null node returns null", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'},
                {id: 3, name: 'Person 3'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    // When accessing b.name and b is null (no match), should return null
    const match = new Runner(`
        MATCH (a:Person)
        OPTIONAL MATCH (a)-[:KNOWS]->(b:Person)
        RETURN a.name AS name, b.name AS friend_name
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ name: "Person 1", friend_name: "Person 2" });
    expect(results[1]).toEqual({ name: "Person 2", friend_name: null });
    expect(results[2]).toEqual({ name: "Person 3", friend_name: null });
});

test("Test optional match where all nodes match", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 1}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    // All persons have KNOWS relationships, so no null values
    const match = new Runner(`
        MATCH (a:Person)
        OPTIONAL MATCH (a)-[:KNOWS]->(b:Person)
        RETURN a.name AS name, b.name AS friend
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ name: "Person 1", friend: "Person 2" });
    expect(results[1]).toEqual({ name: "Person 2", friend: "Person 1" });
});

test("Test optional match with no data returns nulls", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    // KNOWS relationship type exists but has no data
    const match = new Runner(`
        MATCH (a:Person)
        OPTIONAL MATCH (a)-[:KNOWS]->(b:Person)
        RETURN a.name AS name, b AS friend
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0].name).toBe("Person 1");
    expect(results[0].friend).toBeNull();
    expect(results[1].name).toBe("Person 2");
    expect(results[1].friend).toBeNull();
});

test("Test optional match with aggregation", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'},
                {id: 3, name: 'Person 3'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 1, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    // Collect friends per person; Person 2 and 3 have no friends
    const match = new Runner(`
        MATCH (a:Person)
        OPTIONAL MATCH (a)-[:KNOWS]->(b:Person)
        RETURN a.name AS name, collect(b) AS friends
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(3);
    expect(results[0].name).toBe("Person 1");
    expect(results[0].friends.length).toBe(2);
    expect(results[1].name).toBe("Person 2");
    expect(results[1].friends.length).toBe(0); // null is not collected
    expect(results[2].name).toBe("Person 3");
    expect(results[2].friends.length).toBe(0); // null is not collected
});

test("Test standalone optional match returns data when label exists", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    // Standalone OPTIONAL MATCH with relationship where only Person 1 has a match
    const match = new Runner(`
        OPTIONAL MATCH (a:Person)-[:KNOWS]->(b:Person)
        RETURN a.name AS name, b.name AS friend
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ name: "Person 1", friend: "Person 2" });
});

test("Test optional match returns full node when matched", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    // OPTIONAL MATCH on existing label returns actual nodes
    const match = new Runner(`
        OPTIONAL MATCH (n:Person)
        RETURN n.name AS name
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ name: "Person 1" });
    expect(results[1]).toEqual({ name: "Person 2" });
});

test("Test schema() returns nodes and relationships with sample data", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Animal) AS {
            UNWIND [
                {id: 1, species: 'Cat', legs: 4},
                {id: 2, species: 'Dog', legs: 4}
            ] AS record
            RETURN record.id AS id, record.species AS species, record.legs AS legs
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Animal)-[:CHASES]-(:Animal) AS {
            UNWIND [
                {left_id: 2, right_id: 1, speed: 'fast'}
            ] AS record
            RETURN record.left_id AS left_id, record.right_id AS right_id, record.speed AS speed
        }
    `).run();

    const runner = new Runner(
        "CALL schema() YIELD kind, label, type, from_label, to_label, properties, sample RETURN kind, label, type, from_label, to_label, properties, sample"
    );
    await runner.run();
    const results = runner.results;

    const animal = results.find((r: any) => r.kind === "Node" && r.label === "Animal");
    expect(animal).toBeDefined();
    expect(animal.properties).toEqual(["species", "legs"]);
    expect(animal.sample).toBeDefined();
    expect(animal.sample).not.toHaveProperty("id");
    expect(animal.sample).toHaveProperty("species");
    expect(animal.sample).toHaveProperty("legs");

    const chases = results.find((r: any) => r.kind === "Relationship" && r.type === "CHASES");
    expect(chases).toBeDefined();
    expect(chases.label).toBeNull();
    expect(chases.from_label).toBe("Animal");
    expect(chases.to_label).toBe("Animal");
    expect(chases.properties).toEqual(["speed"]);
    expect(chases.sample).toBeDefined();
    expect(chases.sample).not.toHaveProperty("left_id");
    expect(chases.sample).not.toHaveProperty("right_id");
    expect(chases.sample).toHaveProperty("speed");
});

test("Test reserved keywords as identifiers", async () => {
    const runner = new Runner(`
        WITH 1 AS return
        RETURN return
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0].return).toBe(1);
});

test("Test reserved keywords as parts of identifiers", async () => {
    const runner = new Runner(`
        unwind [
            {from: "Alice", to: "Bob", organizer: "Charlie"},
            {from: "Bob", to: "Charlie", organizer: "Alice"},
            {from: "Charlie", to: "Alice", organizer: "Bob"}
        ] as data
        return data.from as from, data.to as to, data.organizer as organizer
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ from: "Alice", to: "Bob", organizer: "Charlie" });
    expect(results[1]).toEqual({ from: "Bob", to: "Charlie", organizer: "Alice" });
    expect(results[2]).toEqual({ from: "Charlie", to: "Alice", organizer: "Bob" });
});

test("Test structural keywords as aliases and references", async () => {
    const runner = new Runner(`
        WITH 1 AS case, 2 AS when, 3 AS then, 4 AS else, 5 AS end, 6 AS null
        RETURN case, when, then, else, end, null
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ case: 1, when: 2, then: 3, else: 4, end: 5, null: 6 });
});

test("Test predicate variables can use keywords", async () => {
    const runner = new Runner(`
        RETURN all(from IN [1, 2, 3] WHERE from > 0) AS all_positive,
               any(where IN [0, 1, 2] WHERE where > 1) AS any_gt_one
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ all_positive: true, any_gt_one: true });
});

test("Test reserved keywords as relationship types and labels", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Return) AS {
            unwind [
                {id: 1, name: 'Node 1'},
                {id: 2, name: 'Node 2'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Return)-[:With]-(:Return) AS {
            unwind [
                {left_id: 1, right_id: 2}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    const match = new Runner(`
        MATCH (a:Return)-[:With]->(b:Return)
        RETURN a.name AS name1, b.name AS name2
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ name1: "Node 1", name2: "Node 2" });
});

test("Test match with node reference passed through WITH", async () => {
    await new Runner(`
        CREATE VIRTUAL (:User) AS {
            UNWIND [
                {id: 1, name: 'Alice', mail: 'alice@test.com', jobTitle: 'CEO'},
                {id: 2, name: 'Bob', mail: 'bob@test.com', jobTitle: 'VP'},
                {id: 3, name: 'Carol', mail: 'carol@test.com', jobTitle: 'VP'},
                {id: 4, name: 'Dave', mail: 'dave@test.com', jobTitle: 'Engineer'}
            ] AS record
            RETURN record.id AS id, record.name AS name, record.mail AS mail, record.jobTitle AS jobTitle
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:User)-[:MANAGES]-(:User) AS {
            UNWIND [
                {left_id: 1, right_id: 2},
                {left_id: 1, right_id: 3},
                {left_id: 2, right_id: 4}
            ] AS record
            RETURN record.left_id AS left_id, record.right_id AS right_id
        }
    `).run();
    // Equivalent to:
    //   MATCH (ceo:User)-[:MANAGES]->(dr1:User)
    //   WHERE ceo.jobTitle = 'CEO'
    //   WITH ceo, dr1
    //   MATCH (ceo)-[:MANAGES]->(dr2:User)
    //   WHERE dr1.mail <> dr2.mail
    //   RETURN ceo, dr1, dr2
    const match = new Runner(`
        MATCH (ceo:User)-[:MANAGES]->(dr1:User)
        WHERE ceo.jobTitle = 'CEO'
        WITH ceo, dr1
        MATCH (ceo)-[:MANAGES]->(dr2:User)
        WHERE dr1.mail <> dr2.mail
        RETURN ceo.name AS ceo, dr1.name AS dr1, dr2.name AS dr2
    `);
    await match.run();
    const results = match.results;
    // CEO (Alice) manages Bob and Carol. All distinct pairs:
    // (Alice, Bob, Carol) and (Alice, Carol, Bob)
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ ceo: "Alice", dr1: "Bob", dr2: "Carol" });
    expect(results[1]).toEqual({ ceo: "Alice", dr1: "Carol", dr2: "Bob" });
});

test("Test match with node reference reuse with label", async () => {
    await new Runner(`
        CREATE VIRTUAL (:RefLabelUser) AS {
            UNWIND [
                {id: 1, name: 'Alice', jobTitle: 'CEO'},
                {id: 2, name: 'Bob', jobTitle: 'VP'},
                {id: 3, name: 'Carol', jobTitle: 'VP'},
                {id: 4, name: 'Dave', jobTitle: 'Engineer'}
            ] AS record
            RETURN record.id AS id, record.name AS name, record.jobTitle AS jobTitle
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:RefLabelUser)-[:MANAGES]-(:RefLabelUser) AS {
            UNWIND [
                {left_id: 1, right_id: 2},
                {left_id: 1, right_id: 3},
                {left_id: 2, right_id: 4}
            ] AS record
            RETURN record.left_id AS left_id, record.right_id AS right_id
        }
    `).run();
    // Uses (ceo:RefLabelUser) with label in both MATCH clauses.
    // Previously this would create a new node instead of a NodeReference.
    const match = new Runner(`
        MATCH (ceo:RefLabelUser)-[:MANAGES]->(dr1:RefLabelUser)
        WHERE ceo.jobTitle = 'CEO'
        WITH ceo, dr1
        MATCH (ceo:RefLabelUser)-[:MANAGES]->(dr2:RefLabelUser)
        WHERE dr1.name <> dr2.name
        RETURN ceo.name AS ceo, dr1.name AS dr1, dr2.name AS dr2
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ ceo: "Alice", dr1: "Bob", dr2: "Carol" });
    expect(results[1]).toEqual({ ceo: "Alice", dr1: "Carol", dr2: "Bob" });
});

test("Test WHERE with IS NULL", async () => {
    const runner = new Runner(`
        unwind [{name: 'Alice', age: 30}, {name: 'Bob'}] as person
        with person.name as name, person.age as age
        where age IS NULL
        return name
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ name: "Bob" });
});

test("Test WHERE with IS NOT NULL", async () => {
    const runner = new Runner(`
        unwind [{name: 'Alice', age: 30}, {name: 'Bob'}] as person
        with person.name as name, person.age as age
        where age IS NOT NULL
        return name, age
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ name: "Alice", age: 30 });
});

test("Test WHERE with IS NOT NULL filters multiple results", async () => {
    const runner = new Runner(`
        unwind [{name: 'Alice', age: 30}, {name: 'Bob'}, {name: 'Carol', age: 25}] as person
        with person.name as name, person.age as age
        where age IS NOT NULL
        return name, age
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ name: "Alice", age: 30 });
    expect(results[1]).toEqual({ name: "Carol", age: 25 });
});

test("Test WHERE with IN list check", async () => {
    const runner = new Runner(`
        unwind range(1, 10) as n
        with n
        where n IN [2, 4, 6, 8]
        return n
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(4);
    expect(results.map((r: any) => r.n)).toEqual([2, 4, 6, 8]);
});

test("Test WHERE with NOT IN list check", async () => {
    const runner = new Runner(`
        unwind range(1, 5) as n
        with n
        where n NOT IN [2, 4]
        return n
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results.map((r: any) => r.n)).toEqual([1, 3, 5]);
});

test("Test WHERE with IN string list", async () => {
    const runner = new Runner(`
        unwind ['apple', 'banana', 'cherry', 'date'] as fruit
        with fruit
        where fruit IN ['banana', 'date']
        return fruit
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results.map((r: any) => r.fruit)).toEqual(["banana", "date"]);
});

test("Test WHERE with IN combined with AND", async () => {
    const runner = new Runner(`
        unwind range(1, 20) as n
        with n
        where n IN [1, 5, 10, 15, 20] AND n > 5
        return n
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results.map((r: any) => r.n)).toEqual([10, 15, 20]);
});

test("Test WHERE with AND before IN", async () => {
    const runner = new Runner(`
        unwind ['expert', 'intermediate', 'beginner'] as proficiency
        with proficiency where 1=1 and proficiency in ['expert']
        return proficiency
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ proficiency: "expert" });
});

test("Test WHERE with AND before NOT IN", async () => {
    const runner = new Runner(`
        unwind ['expert', 'intermediate', 'beginner'] as proficiency
        with proficiency where 1=1 and proficiency not in ['expert']
        return proficiency
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results.map((r: any) => r.proficiency)).toEqual(["intermediate", "beginner"]);
});

test("Test WHERE with OR before IN", async () => {
    const runner = new Runner(`
        unwind range(1, 10) as n
        with n where 1=0 or n in [3, 7]
        return n
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results.map((r: any) => r.n)).toEqual([3, 7]);
});

test("Test IN as return expression with AND in WHERE", async () => {
    const runner = new Runner(`
        unwind ['expert', 'intermediate', 'beginner'] as proficiency
        with proficiency where 1=1 and proficiency in ['expert']
        return proficiency, proficiency in ['expert'] as isExpert
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ proficiency: "expert", isExpert: 1 });
});

test("Test WHERE with CONTAINS", async () => {
    const runner = new Runner(`
        unwind ['apple', 'banana', 'grape', 'pineapple'] as fruit
        with fruit
        where fruit CONTAINS 'apple'
        return fruit
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results.map((r: any) => r.fruit)).toEqual(["apple", "pineapple"]);
});

test("Test WHERE with NOT CONTAINS", async () => {
    const runner = new Runner(`
        unwind ['apple', 'banana', 'grape', 'pineapple'] as fruit
        with fruit
        where fruit NOT CONTAINS 'apple'
        return fruit
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results.map((r: any) => r.fruit)).toEqual(["banana", "grape"]);
});

test("Test WHERE with STARTS WITH", async () => {
    const runner = new Runner(`
        unwind ['apple', 'apricot', 'banana', 'avocado'] as fruit
        with fruit
        where fruit STARTS WITH 'ap'
        return fruit
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results.map((r: any) => r.fruit)).toEqual(["apple", "apricot"]);
});

test("Test WHERE with NOT STARTS WITH", async () => {
    const runner = new Runner(`
        unwind ['apple', 'apricot', 'banana', 'avocado'] as fruit
        with fruit
        where fruit NOT STARTS WITH 'ap'
        return fruit
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results.map((r: any) => r.fruit)).toEqual(["banana", "avocado"]);
});

test("Test WHERE with ENDS WITH", async () => {
    const runner = new Runner(`
        unwind ['apple', 'pineapple', 'banana', 'grape'] as fruit
        with fruit
        where fruit ENDS WITH 'ple'
        return fruit
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results.map((r: any) => r.fruit)).toEqual(["apple", "pineapple"]);
});

test("Test WHERE with NOT ENDS WITH", async () => {
    const runner = new Runner(`
        unwind ['apple', 'pineapple', 'banana', 'grape'] as fruit
        with fruit
        where fruit NOT ENDS WITH 'ple'
        return fruit
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results.map((r: any) => r.fruit)).toEqual(["banana", "grape"]);
});

test("Test WHERE with CONTAINS combined with AND", async () => {
    const runner = new Runner(`
        unwind ['apple', 'pineapple', 'applesauce', 'banana'] as fruit
        with fruit
        where fruit CONTAINS 'apple' AND fruit STARTS WITH 'pine'
        return fruit
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0].fruit).toBe("pineapple");
});

test("Test string operators with null propagation", async () => {
    const runner = new Runner(`
        unwind ['apple', null, 'banana', null, 'pineapple'] as fruit
        with fruit
        where fruit CONTAINS 'apple'
        return fruit
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results.map((r: any) => r.fruit)).toEqual(["apple", "pineapple"]);
});

test("Test STARTS WITH with null propagation", async () => {
    const runner = new Runner(`
        unwind ['apple', null, 'banana'] as fruit
        with fruit
        where fruit STARTS WITH 'app'
        return fruit
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0].fruit).toBe("apple");
});

test("Test ENDS WITH with null propagation", async () => {
    const runner = new Runner(`
        unwind ['apple', null, 'banana'] as fruit
        with fruit
        where fruit ENDS WITH 'ple'
        return fruit
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0].fruit).toBe("apple");
});

test("Test toLower with CONTAINS on null values", async () => {
    const runner = new Runner(`
        unwind ['Apple', null, 'PINEAPPLE', 'banana'] as fruit
        with fruit
        where toLower(fruit) CONTAINS 'apple'
        return fruit
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results.map((r: any) => r.fruit)).toEqual(["Apple", "PINEAPPLE"]);
});

test("Test collected nodes and re-matching", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'},
                {id: 3, name: 'Person 3'},
                {id: 4, name: 'Person 4'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3},
                {left_id: 3, right_id: 4}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    const match = new Runner(`
        MATCH (a:Person)-[:KNOWS*0..3]->(b:Person)
        WITH collect(a) AS persons, b
        UNWIND persons AS p
        match (p)-[:KNOWS]->(:Person)
        return p.name AS name
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(9);
    const names = results.map((r: any) => r.name);
    expect(names).toContain("Person 1");
    expect(names).toContain("Person 2");
    expect(names).toContain("Person 3");
});

test("Test collected patterns and unwind", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'},
                {id: 3, name: 'Person 3'},
                {id: 4, name: 'Person 4'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3},
                {left_id: 3, right_id: 4}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    const match = new Runner(`
        MATCH p=(a:Person)-[:KNOWS*0..3]->(b:Person)
        WITH collect(p) AS patterns
        UNWIND patterns AS pattern
        RETURN pattern
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(10);
    // Index 0: Person 1 zero-hop - pattern = [node1] (single node)
    expect(results[0].pattern.length).toBe(1);
    expect(results[0].pattern[0].id).toBe(1);

    // Index 1: Person 1 -> Person 2 (1-hop)
    expect(results[1].pattern.length).toBe(3);

    // Index 2: Person 1 -> Person 2 -> Person 3 (2-hop)
    expect(results[2].pattern.length).toBe(5);

    // Index 3: Person 1 -> Person 2 -> Person 3 -> Person 4 (3-hop)
    expect(results[3].pattern.length).toBe(7);

    // Index 4: Person 2 zero-hop - pattern = [node2]
    expect(results[4].pattern.length).toBe(1);
    expect(results[4].pattern[0].id).toBe(2);

    // Index 5: Person 2 -> Person 3 (1-hop)
    expect(results[5].pattern.length).toBe(3);

    // Index 6: Person 2 -> Person 3 -> Person 4 (2-hop)
    expect(results[6].pattern.length).toBe(5);

    // Index 7: Person 3 zero-hop - pattern = [node3]
    expect(results[7].pattern.length).toBe(1);
    expect(results[7].pattern[0].id).toBe(3);

    // Index 8: Person 3 -> Person 4 (1-hop)
    expect(results[8].pattern.length).toBe(3);

    // Index 9: Person 4 zero-hop - pattern = [node4]
    expect(results[9].pattern.length).toBe(1);
    expect(results[9].pattern[0].id).toBe(4);
});

// ============================================================
// Add operator tests
// ============================================================

test("Test add two integers", async () => {
    const runner = new Runner("return 1 + 2 as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: 3 });
});

test("Test add negative number", async () => {
    const runner = new Runner("return -3 + 7 as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: 4 });
});

test("Test add to negative result", async () => {
    const runner = new Runner("return 0 - 10 + 4 as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: -6 });
});

test("Test negative literal after an operator", async () => {
    const runner = new Runner("return 3 * -1 as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: -3 });
});

test("Test negative literal as first function argument", async () => {
    const runner = new Runner("return round(-1.25, 1) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: -1.3 });
});

test("Test negative literal after a comparison operator", async () => {
    const runner = new Runner("unwind [-5, 3] as x return x where x < -1");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ x: -5 });
});

test("Test negative literal in a list literal", async () => {
    const runner = new Runner("return [-1, 2] as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: [-1, 2] });
});

test("Test negative literal in parentheses", async () => {
    const runner = new Runner("return (-1) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: -1 });
});

test("Test subtraction after a parenthesised expression", async () => {
    const runner = new Runner("return (5 + 5) - 1 as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: 9 });
});

test("Test unary minus on a variable", async () => {
    const runner = new Runner("unwind [5] as x return -x as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: -5 });
});

test("Test unary minus on an aggregate", async () => {
    const runner = new Runner("unwind [1, 2, 3] as x return -count(x) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: -3 });
});

test("Test unary minus on a property access", async () => {
    const runner = new Runner("unwind [{a: 4}] as row return -row.a as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: -4 });
});

test("Test unary minus on a parenthesised expression", async () => {
    const runner = new Runner("return -(2 + 3) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: -5 });
});

test("Test unary minus binds to a single operand", async () => {
    const runner = new Runner("unwind [5] as x return -x + 5 as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: 0 });
});

test("Test unary minus after an operator", async () => {
    const runner = new Runner("unwind [5] as x return 3 * -x as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: -15 });
});

test("Test unary minus on null returns null", async () => {
    const runner = new Runner("unwind [null] as x return -x as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test subtraction of a variable is not unary", async () => {
    const runner = new Runner("unwind [5] as x return 10-x as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: 5 });
});

test("Test add zero", async () => {
    const runner = new Runner("return 42 + 0 as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: 42 });
});

test("Test add floating point numbers", async () => {
    const runner = new Runner("return 1.5 + 2.3 as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0].result).toBeCloseTo(3.8);
});

test("Test add integer and float", async () => {
    const runner = new Runner("return 1 + 0.5 as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0].result).toBeCloseTo(1.5);
});

test("Test add strings", async () => {
    const runner = new Runner('return "hello" + " world" as result');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "hello world" });
});

test("Test add empty strings", async () => {
    const runner = new Runner('return "" + "" as result');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "" });
});

test("Test add string and empty string", async () => {
    const runner = new Runner('return "hello" + "" as result');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "hello" });
});

test("Test add two lists", async () => {
    const runner = new Runner("return [1, 2] + [3, 4] as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: [1, 2, 3, 4] });
});

test("Test add empty list to list", async () => {
    const runner = new Runner("return [1, 2, 3] + [] as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: [1, 2, 3] });
});

test("Test add two empty lists", async () => {
    const runner = new Runner("return [] + [] as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: [] });
});

test("Test add lists with mixed types", async () => {
    const runner = new Runner('return [1, "a"] + [2, "b"] as result');
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: [1, "a", 2, "b"] });
});

test("Test add chained three numbers", async () => {
    const runner = new Runner("return 1 + 2 + 3 as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: 6 });
});

test("Test add chained multiple numbers", async () => {
    const runner = new Runner("return 10 + 20 + 30 + 40 as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: 100 });
});

test("Test add large numbers", async () => {
    const runner = new Runner("return 1000000 + 2000000 as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: 3000000 });
});

test("Test add with unwind", async () => {
    const runner = new Runner("unwind [1, 2, 3] as x return x + 10 as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ result: 11 });
    expect(results[1]).toEqual({ result: 12 });
    expect(results[2]).toEqual({ result: 13 });
});

test("Test add with multiple return expressions", async () => {
    const runner = new Runner("return 1 + 2 as sum1, 3 + 4 as sum2, 5 + 6 as sum3");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ sum1: 3, sum2: 7, sum3: 11 });
});

test("Test add mixed with other operators", async () => {
    const runner = new Runner("return 2 + 3 * 4 as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: 14 });
});

test("Test add with parentheses", async () => {
    const runner = new Runner("return (2 + 3) * 4 as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: 20 });
});

test("Test add nested lists", async () => {
    const runner = new Runner("return [[1, 2]] + [[3, 4]] as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({
        result: [
            [1, 2],
            [3, 4],
        ],
    });
});

test("Test add with with clause", async () => {
    const runner = new Runner("with 5 as a, 10 as b return a + b as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: 15 });
});

// ============================================================
// UNION and UNION ALL tests
// ============================================================

test("Test UNION with simple values", async () => {
    const runner = new Runner("WITH 1 AS x RETURN x UNION WITH 2 AS x RETURN x");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results).toEqual([{ x: 1 }, { x: 2 }]);
});

test("Test UNION removes duplicates", async () => {
    const runner = new Runner("WITH 1 AS x RETURN x UNION WITH 1 AS x RETURN x");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results).toEqual([{ x: 1 }]);
});

test("Test UNION ALL keeps duplicates", async () => {
    const runner = new Runner("WITH 1 AS x RETURN x UNION ALL WITH 1 AS x RETURN x");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results).toEqual([{ x: 1 }, { x: 1 }]);
});

test("Test UNION with multiple columns", async () => {
    const runner = new Runner(
        "WITH 1 AS a, 'hello' AS b RETURN a, b UNION WITH 2 AS a, 'world' AS b RETURN a, b"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results).toEqual([
        { a: 1, b: "hello" },
        { a: 2, b: "world" },
    ]);
});

test("Test UNION ALL with multiple columns", async () => {
    const runner = new Runner(
        "WITH 1 AS a RETURN a UNION ALL WITH 2 AS a RETURN a UNION ALL WITH 3 AS a RETURN a"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results).toEqual([{ a: 1 }, { a: 2 }, { a: 3 }]);
});

test("Test chained UNION removes duplicates across all branches", async () => {
    const runner = new Runner(
        "WITH 1 AS x RETURN x UNION WITH 2 AS x RETURN x UNION WITH 1 AS x RETURN x"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results).toEqual([{ x: 1 }, { x: 2 }]);
});

test("Test UNION with unwind", async () => {
    const runner = new Runner("UNWIND [1, 2] AS x RETURN x UNION UNWIND [3, 4] AS x RETURN x");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(4);
    expect(results).toEqual([{ x: 1 }, { x: 2 }, { x: 3 }, { x: 4 }]);
});

test("Test UNION with mismatched columns throws error", async () => {
    const runner = new Runner("WITH 1 AS x RETURN x UNION WITH 2 AS y RETURN y");
    await expect(runner.run()).rejects.toThrow(
        "All sub queries in a UNION must have the same return column names"
    );
});

test("Test UNION with empty left side", async () => {
    const runner = new Runner("UNWIND [] AS x RETURN x UNION WITH 1 AS x RETURN x");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results).toEqual([{ x: 1 }]);
});

test("Test UNION with empty right side", async () => {
    const runner = new Runner("WITH 1 AS x RETURN x UNION UNWIND [] AS x RETURN x");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results).toEqual([{ x: 1 }]);
});

test("Test language name hits query with virtual graph", async () => {
    // Create Language nodes
    await new Runner(`
        CREATE VIRTUAL (:Language) AS {
            UNWIND [
                {id: 1, name: 'Python'},
                {id: 2, name: 'JavaScript'},
                {id: 3, name: 'TypeScript'}
            ] AS record
            RETURN record.id AS id, record.name AS name
        }
    `).run();

    // Create Chat nodes with messages
    await new Runner(`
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
    `).run();

    // Create User nodes
    await new Runner(`
        CREATE VIRTUAL (:User) AS {
            UNWIND [
                {id: 1, displayName: 'Alice'},
                {id: 2, displayName: 'Bob'},
                {id: 3, displayName: 'Charlie'}
            ] AS record
            RETURN record.id AS id, record.displayName AS displayName
        }
    `).run();

    // Create PARTICIPATES_IN relationships
    await new Runner(`
        CREATE VIRTUAL (:User)-[:PARTICIPATES_IN]-(:Chat) AS {
            UNWIND [
                {left_id: 1, right_id: 1},
                {left_id: 2, right_id: 1},
                {left_id: 3, right_id: 2},
                {left_id: 1, right_id: 2}
            ] AS record
            RETURN record.left_id AS left_id, record.right_id AS right_id
        }
    `).run();

    // Run the original query (using 'sender' alias since 'from' is a reserved keyword)
    const runner = new Runner(`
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
    `);
    await runner.run();
    const results = runner.results;

    // Messages that mention a language name or the word "language(s)":
    // 1. "I love Python and JavaScript" - langNameHits=2 (matches Python and JavaScript)
    // 2. "What languages do you prefer?" - contains "languages"
    // 3. "TypeScript is great for language tooling" - langNameHits=1, also contains "language"
    expect(results.length).toBe(3);
    expect(results[0].chat).toBe("Dev Discussion");
    expect(results[0].message).toBe("I love Python and JavaScript");
    expect(results[0].sender).toBe("Alice");
    expect(results[1].chat).toBe("Dev Discussion");
    expect(results[1].message).toBe("What languages do you prefer?");
    expect(results[1].sender).toBe("Bob");
    expect(results[2].chat).toBe("General");
    expect(results[2].message).toBe("TypeScript is great for language tooling");
    expect(results[2].sender).toBe("Alice");
});

test("Test sum with empty collected array", async () => {
    // Reproduces the original bug: collect on empty input should yield []
    // and sum over that empty array should return 0, not throw
    const runner = new Runner(`
        UNWIND [] AS lang
        WITH collect(distinct lang) AS langs
        UNWIND ['hello', 'world'] AS msg
        WITH msg, langs, sum(l IN langs | 1 where toLower(msg) CONTAINS toLower(l)) AS hits
        RETURN msg, hits
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ msg: "hello", hits: 0 });
    expect(results[1]).toEqual({ msg: "world", hits: 0 });
});

test("Test sum where all elements filtered returns 0", async () => {
    const runner = new Runner("RETURN sum(n in [1, 2, 3] | n where n > 100) as sum");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ sum: 0 });
});

test("Test sum over empty array returns 0", async () => {
    const runner = new Runner("WITH [] AS arr RETURN sum(n in arr | n) as sum");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ sum: 0 });
});

test("Test match with ORed relationship types", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'},
                {id: 3, name: 'Charlie'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:FOLLOWS]-(:Person) AS {
            unwind [
                {left_id: 2, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    const match = new Runner(`
        MATCH (a:Person)-[:KNOWS|FOLLOWS]->(b:Person)
        RETURN a.name AS name1, b.name AS name2
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ name1: "Alice", name2: "Bob" });
    expect(results[1]).toEqual({ name1: "Bob", name2: "Charlie" });
});

test("Test match with ORed relationship types with optional colon syntax", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Animal) AS {
            unwind [
                {id: 1, name: 'Cat'},
                {id: 2, name: 'Dog'},
                {id: 3, name: 'Fish'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Animal)-[:CHASES]-(:Animal) AS {
            unwind [
                {left_id: 1, right_id: 2}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Animal)-[:EATS]-(:Animal) AS {
            unwind [
                {left_id: 1, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    const match = new Runner(`
        MATCH (a:Animal)-[:CHASES|:EATS]->(b:Animal)
        RETURN a.name AS name1, b.name AS name2
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ name1: "Cat", name2: "Dog" });
    expect(results[1]).toEqual({ name1: "Cat", name2: "Fish" });
});

test("Test match with ORed relationship types returns correct type in relationship variable", async () => {
    await new Runner(`
        CREATE VIRTUAL (:City) AS {
            unwind [
                {id: 1, name: 'NYC'},
                {id: 2, name: 'LA'},
                {id: 3, name: 'Chicago'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:City)-[:FLIGHT]-(:City) AS {
            unwind [
                {left_id: 1, right_id: 2, airline: 'Delta'}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id, record.airline as airline
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:City)-[:TRAIN]-(:City) AS {
            unwind [
                {left_id: 1, right_id: 3, line: 'Amtrak'}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id, record.line as line
        }
    `).run();
    const match = new Runner(`
        MATCH (a:City)-[r:FLIGHT|TRAIN]->(b:City)
        RETURN a.name AS from, b.name AS to, r.type AS type
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ from: "NYC", to: "LA", type: "FLIGHT" });
    expect(results[1]).toEqual({ from: "NYC", to: "Chicago", type: "TRAIN" });
});

test("Test match with untyped relationship unions all relationship types", async () => {
    await new Runner(`
        CREATE VIRTUAL (:UntypedCity) AS {
            unwind [
                {id: 1, name: 'NYC'},
                {id: 2, name: 'LA'},
                {id: 3, name: 'Chicago'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:UntypedCity)-[:FLIGHT]-(:UntypedCity) AS {
            unwind [
                {left_id: 1, right_id: 2, carrier: 'Delta'}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id, record.carrier as carrier
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:UntypedCity)-[:TRAIN]-(:UntypedCity) AS {
            unwind [
                {left_id: 1, right_id: 3, carrier: 'Amtrak'}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id, record.carrier as carrier
        }
    `).run();
    const match = new Runner(`
        MATCH (a:UntypedCity)-[r]->(b:UntypedCity)
        RETURN a.name AS from, b.name AS to, r.type AS type
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ from: "NYC", to: "LA", type: "FLIGHT" });
    expect(results[1]).toEqual({ from: "NYC", to: "Chicago", type: "TRAIN" });
});

test("Test match with untyped anonymous relationship", async () => {
    await new Runner(`
        CREATE VIRTUAL (:UntypedAnimal) AS {
            unwind [
                {id: 1, name: 'Cat'},
                {id: 2, name: 'Dog'},
                {id: 3, name: 'Fish'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:UntypedAnimal)-[:CHASES]-(:UntypedAnimal) AS {
            unwind [
                {left_id: 1, right_id: 2}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:UntypedAnimal)-[:EATS]-(:UntypedAnimal) AS {
            unwind [
                {left_id: 1, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();
    const match = new Runner(`
        MATCH (a:UntypedAnimal)-[]->(b:UntypedAnimal)
        RETURN a.name AS from, b.name AS to
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ from: "Cat", to: "Dog" });
    expect(results[1]).toEqual({ from: "Cat", to: "Fish" });
});

test("Test relationship properties can be accessed directly via dot notation", async () => {
    await new Runner(`
        CREATE VIRTUAL (:City) AS {
            unwind [
                {id: 1, name: 'NYC'},
                {id: 2, name: 'LA'},
                {id: 3, name: 'Chicago'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:City)-[:FLIGHT]-(:City) AS {
            unwind [
                {left_id: 1, right_id: 2, airline: 'Delta', duration: 5}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id, record.airline as airline, record.duration as duration
        }
    `).run();
    const match = new Runner(`
        MATCH (a:City)-[r:FLIGHT]->(b:City)
        RETURN a.name AS from, b.name AS to, r.airline AS airline, r.duration AS duration
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ from: "NYC", to: "LA", airline: "Delta", duration: 5 });
});

test("Test relationship properties accessible via both direct access and properties()", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2, since: 2020, strength: 'strong'}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id, record.since as since, record.strength as strength
        }
    `).run();
    const match = new Runner(`
        MATCH (a:Person)-[r:KNOWS]->(b:Person)
        RETURN a.name AS from, b.name AS to, r.since AS since, r.strength AS strength, properties(r).since AS propSince
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({
        from: "Alice",
        to: "Bob",
        since: 2020,
        strength: "strong",
        propSince: 2020,
    });
});

test("Test coalesce returns first non-null value", async () => {
    const runner = new Runner("RETURN coalesce(null, null, 'hello', 'world') as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "hello" });
});

test("Test coalesce returns first argument when not null", async () => {
    const runner = new Runner("RETURN coalesce('first', 'second') as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "first" });
});

test("Test coalesce returns null when all arguments are null", async () => {
    const runner = new Runner("RETURN coalesce(null, null, null) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: null });
});

test("Test coalesce with single non-null argument", async () => {
    const runner = new Runner("RETURN coalesce(42) as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: 42 });
});

test("Test coalesce with mixed types", async () => {
    const runner = new Runner("RETURN coalesce(null, 42, 'hello') as result");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: 42 });
});

test("Test coalesce with property access", async () => {
    const runner = new Runner(
        "WITH {name: 'Alice'} AS person RETURN coalesce(person.nickname, person.name) as result"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ result: "Alice" });
});

// ============================================================
// Temporal / Time Functions
// ============================================================

test("Test datetime() returns current datetime object", async () => {
    const before = Date.now();
    const runner = new Runner("RETURN datetime() AS dt");
    await runner.run();
    const after = Date.now();
    const results = runner.results;
    expect(results.length).toBe(1);
    const dt = results[0].dt;
    expect(dt).toBeDefined();
    expect(typeof dt.year).toBe("number");
    expect(typeof dt.month).toBe("number");
    expect(typeof dt.day).toBe("number");
    expect(typeof dt.hour).toBe("number");
    expect(typeof dt.minute).toBe("number");
    expect(typeof dt.second).toBe("number");
    expect(typeof dt.millisecond).toBe("number");
    expect(typeof dt.epochMillis).toBe("number");
    expect(typeof dt.epochSeconds).toBe("number");
    expect(typeof dt.dayOfWeek).toBe("number");
    expect(typeof dt.dayOfYear).toBe("number");
    expect(typeof dt.quarter).toBe("number");
    expect(typeof dt.formatted).toBe("string");
    // epochMillis should be between before and after
    expect(dt.epochMillis).toBeGreaterThanOrEqual(before);
    expect(dt.epochMillis).toBeLessThanOrEqual(after);
});

test("Test datetime() with ISO string argument", async () => {
    const runner = new Runner("RETURN datetime('2025-06-15T12:30:45.123Z') AS dt");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    const dt = results[0].dt;
    expect(dt.year).toBe(2025);
    expect(dt.month).toBe(6);
    expect(dt.day).toBe(15);
    expect(dt.hour).toBe(12);
    expect(dt.minute).toBe(30);
    expect(dt.second).toBe(45);
    expect(dt.millisecond).toBe(123);
    expect(dt.formatted).toBe("2025-06-15T12:30:45.123Z");
});

test("Test datetime() property access", async () => {
    const runner = new Runner(
        "WITH datetime('2025-06-15T12:30:45.123Z') AS dt RETURN dt.year AS year, dt.month AS month, dt.day AS day"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ year: 2025, month: 6, day: 15 });
});

test("Test date() returns current date object", async () => {
    const runner = new Runner("RETURN date() AS d");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    const d = results[0].d;
    expect(d).toBeDefined();
    expect(typeof d.year).toBe("number");
    expect(typeof d.month).toBe("number");
    expect(typeof d.day).toBe("number");
    expect(typeof d.epochMillis).toBe("number");
    expect(typeof d.dayOfWeek).toBe("number");
    expect(typeof d.dayOfYear).toBe("number");
    expect(typeof d.quarter).toBe("number");
    expect(typeof d.formatted).toBe("string");
    // Should not have time fields
    expect(d.hour).toBeUndefined();
    expect(d.minute).toBeUndefined();
});

test("Test date() with ISO date string", async () => {
    const runner = new Runner("RETURN date('2025-06-15') AS d");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    const d = results[0].d;
    expect(d.year).toBe(2025);
    expect(d.month).toBe(6);
    expect(d.day).toBe(15);
    expect(d.formatted).toBe("2025-06-15");
});

test("Test date() dayOfWeek and quarter", async () => {
    // 2025-06-15 is a Sunday
    const runner = new Runner("RETURN date('2025-06-15') AS d");
    await runner.run();
    const d = runner.results[0].d;
    expect(d.dayOfWeek).toBe(7); // Sunday = 7 in ISO
    expect(d.quarter).toBe(2); // June = Q2
});

test("Test time() returns current UTC time", async () => {
    const runner = new Runner("RETURN time() AS t");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    const t = results[0].t;
    expect(typeof t.hour).toBe("number");
    expect(typeof t.minute).toBe("number");
    expect(typeof t.second).toBe("number");
    expect(typeof t.millisecond).toBe("number");
    expect(typeof t.formatted).toBe("string");
    expect(t.formatted).toMatch(/Z$/); // UTC time ends in Z
});

test("Test localtime() returns current local time", async () => {
    const runner = new Runner("RETURN localtime() AS t");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    const t = results[0].t;
    expect(typeof t.hour).toBe("number");
    expect(typeof t.minute).toBe("number");
    expect(typeof t.second).toBe("number");
    expect(typeof t.millisecond).toBe("number");
    expect(typeof t.formatted).toBe("string");
    expect(t.formatted).not.toMatch(/Z$/); // Local time does not end in Z
});

test("Test localdatetime() returns current local datetime", async () => {
    const runner = new Runner("RETURN localdatetime() AS dt");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    const dt = results[0].dt;
    expect(typeof dt.year).toBe("number");
    expect(typeof dt.month).toBe("number");
    expect(typeof dt.day).toBe("number");
    expect(typeof dt.hour).toBe("number");
    expect(typeof dt.minute).toBe("number");
    expect(typeof dt.second).toBe("number");
    expect(typeof dt.millisecond).toBe("number");
    expect(typeof dt.epochMillis).toBe("number");
    expect(typeof dt.formatted).toBe("string");
    expect(dt.formatted).not.toMatch(/Z$/); // Local datetime does not end in Z
});

test("Test localdatetime() with string argument", async () => {
    const runner = new Runner("RETURN localdatetime('2025-01-20T08:15:30.500Z') AS dt");
    await runner.run();
    const dt = runner.results[0].dt;
    expect(typeof dt.year).toBe("number");
    expect(typeof dt.hour).toBe("number");
    expect(dt.epochMillis).toBeDefined();
});

test("Test timestamp() returns epoch millis", async () => {
    const before = Date.now();
    const runner = new Runner("RETURN timestamp() AS ts");
    await runner.run();
    const after = Date.now();
    const results = runner.results;
    expect(results.length).toBe(1);
    const ts = results[0].ts;
    expect(typeof ts).toBe("number");
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);
});

test("Test datetime() epochMillis matches timestamp()", async () => {
    const runner = new Runner(
        "WITH datetime() AS dt, timestamp() AS ts RETURN dt.epochMillis AS dtMillis, ts AS tsMillis"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    // They should be very close (within a few ms)
    expect(Math.abs(results[0].dtMillis - results[0].tsMillis)).toBeLessThan(100);
});

test("Test date() with property access in WHERE", async () => {
    const runner = new Runner(
        "UNWIND [1, 2, 3] AS x WITH x, date('2025-06-15') AS d WHERE d.quarter = 2 RETURN x"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3); // All 3 pass through since Q2 = 2
});

test("Test datetime() with map argument", async () => {
    const runner = new Runner(
        "RETURN datetime({year: 2024, month: 12, day: 25, hour: 10, minute: 30}) AS dt"
    );
    await runner.run();
    const dt = runner.results[0].dt;
    expect(dt.year).toBe(2024);
    expect(dt.month).toBe(12);
    expect(dt.day).toBe(25);
    expect(dt.quarter).toBe(4); // December = Q4
});

test("Test date() with map argument", async () => {
    const runner = new Runner("RETURN date({year: 2025, month: 3, day: 1}) AS d");
    await runner.run();
    const d = runner.results[0].d;
    expect(d.year).toBe(2025);
    expect(d.month).toBe(3);
    expect(d.day).toBe(1);
    expect(d.quarter).toBe(1); // March = Q1
});

test("Test id() function with node", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            UNWIND [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'}
            ] AS record
            RETURN record.id AS id, record.name AS name
        }
    `).run();
    const match = new Runner(`
        MATCH (n:Person)
        RETURN id(n) AS nodeId
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ nodeId: 1 });
    expect(results[1]).toEqual({ nodeId: 2 });
});

test("Test id() function with null", async () => {
    const runner = new Runner("RETURN id(null) AS nodeId");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ nodeId: null });
});

test("Test id() function with relationship", async () => {
    await new Runner(`
        CREATE VIRTUAL (:City) AS {
            UNWIND [
                {id: 1, name: 'New York'},
                {id: 2, name: 'Boston'}
            ] AS record
            RETURN record.id AS id, record.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:City)-[:CONNECTED_TO]-(:City) AS {
            UNWIND [
                {left_id: 1, right_id: 2}
            ] AS record
            RETURN record.left_id AS left_id, record.right_id AS right_id
        }
    `).run();
    const match = new Runner(`
        MATCH (a:City)-[r:CONNECTED_TO]->(b:City)
        RETURN id(r) AS relId
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ relId: "CONNECTED_TO" });
});

test("Test elementId() function with node", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            UNWIND [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'}
            ] AS record
            RETURN record.id AS id, record.name AS name
        }
    `).run();
    const match = new Runner(`
        MATCH (n:Person)
        RETURN elementId(n) AS eid
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ eid: "1" });
    expect(results[1]).toEqual({ eid: "2" });
});

test("Test elementId() function with null", async () => {
    const runner = new Runner("RETURN elementId(null) AS eid");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ eid: null });
});

test("Test labels() function with node", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            UNWIND [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'}
            ] AS record
            RETURN record.id AS id, record.name AS name
        }
    `).run();
    const match = new Runner(`
        MATCH (n:Person)
        RETURN labels(n) AS nodeLabels
    `);
    await match.run();
    const results = match.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ nodeLabels: ["Person"] });
    expect(results[1]).toEqual({ nodeLabels: ["Person"] });
});

test("Test labels() function with null", async () => {
    const runner = new Runner("RETURN labels(null) AS nodeLabels");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ nodeLabels: null });
});

test("Test head() function", async () => {
    const runner = new Runner("RETURN head([1, 2, 3]) AS h");
    await runner.run();
    expect(runner.results.length).toBe(1);
    expect(runner.results[0]).toEqual({ h: 1 });
});

test("Test head() function with empty list", async () => {
    const runner = new Runner("RETURN head([]) AS h");
    await runner.run();
    expect(runner.results[0]).toEqual({ h: null });
});

test("Test head() function with null", async () => {
    const runner = new Runner("RETURN head(null) AS h");
    await runner.run();
    expect(runner.results[0]).toEqual({ h: null });
});

test("Test tail() function", async () => {
    const runner = new Runner("RETURN tail([1, 2, 3]) AS t");
    await runner.run();
    expect(runner.results.length).toBe(1);
    expect(runner.results[0]).toEqual({ t: [2, 3] });
});

test("Test tail() function with single element", async () => {
    const runner = new Runner("RETURN tail([1]) AS t");
    await runner.run();
    expect(runner.results[0]).toEqual({ t: [] });
});

test("Test tail() function with null", async () => {
    const runner = new Runner("RETURN tail(null) AS t");
    await runner.run();
    expect(runner.results[0]).toEqual({ t: null });
});

test("Test last() function", async () => {
    const runner = new Runner("RETURN last([1, 2, 3]) AS l");
    await runner.run();
    expect(runner.results.length).toBe(1);
    expect(runner.results[0]).toEqual({ l: 3 });
});

test("Test last() function with empty list", async () => {
    const runner = new Runner("RETURN last([]) AS l");
    await runner.run();
    expect(runner.results[0]).toEqual({ l: null });
});

test("Test last() function with null", async () => {
    const runner = new Runner("RETURN last(null) AS l");
    await runner.run();
    expect(runner.results[0]).toEqual({ l: null });
});

test("Test toInteger() function with string", async () => {
    const runner = new Runner('RETURN toInteger("42") AS i');
    await runner.run();
    expect(runner.results[0]).toEqual({ i: 42 });
});

test("Test toInteger() function with float", async () => {
    const runner = new Runner("RETURN toInteger(3.14) AS i");
    await runner.run();
    expect(runner.results[0]).toEqual({ i: 3 });
});

test("Test toInteger() function with boolean", async () => {
    const runner = new Runner("RETURN toInteger(true) AS i");
    await runner.run();
    expect(runner.results[0]).toEqual({ i: 1 });
});

test("Test toInteger() function with null", async () => {
    const runner = new Runner("RETURN toInteger(null) AS i");
    await runner.run();
    expect(runner.results[0]).toEqual({ i: null });
});

test("Test toFloat() function with string", async () => {
    const runner = new Runner('RETURN toFloat("3.14") AS f');
    await runner.run();
    expect(runner.results[0]).toEqual({ f: 3.14 });
});

test("Test toFloat() function with integer", async () => {
    const runner = new Runner("RETURN toFloat(42) AS f");
    await runner.run();
    expect(runner.results[0]).toEqual({ f: 42 });
});

test("Test toFloat() function with boolean", async () => {
    const runner = new Runner("RETURN toFloat(true) AS f");
    await runner.run();
    expect(runner.results[0]).toEqual({ f: 1.0 });
});

test("Test toFloat() function with null", async () => {
    const runner = new Runner("RETURN toFloat(null) AS f");
    await runner.run();
    expect(runner.results[0]).toEqual({ f: null });
});

test("Test duration() with ISO 8601 string", async () => {
    const runner = new Runner("RETURN duration('P1Y2M3DT4H5M6S') AS d");
    await runner.run();
    const d = runner.results[0].d;
    expect(d.years).toBe(1);
    expect(d.months).toBe(2);
    expect(d.days).toBe(3);
    expect(d.hours).toBe(4);
    expect(d.minutes).toBe(5);
    expect(d.seconds).toBe(6);
    expect(d.totalMonths).toBe(14);
    expect(d.formatted).toBe("P1Y2M3DT4H5M6S");
});

test("Test duration() with map argument", async () => {
    const runner = new Runner("RETURN duration({days: 14, hours: 16}) AS d");
    await runner.run();
    const d = runner.results[0].d;
    expect(d.days).toBe(14);
    expect(d.hours).toBe(16);
    expect(d.totalDays).toBe(14);
    expect(d.totalSeconds).toBe(57600);
});

test("Test duration() with weeks", async () => {
    const runner = new Runner("RETURN duration('P2W') AS d");
    await runner.run();
    const d = runner.results[0].d;
    expect(d.weeks).toBe(2);
    expect(d.days).toBe(14);
    expect(d.totalDays).toBe(14);
});

test("Test duration() with null", async () => {
    const runner = new Runner("RETURN duration(null) AS d");
    await runner.run();
    expect(runner.results[0]).toEqual({ d: null });
});

test("Test duration() with time only", async () => {
    const runner = new Runner("RETURN duration('PT2H30M') AS d");
    await runner.run();
    const d = runner.results[0].d;
    expect(d.hours).toBe(2);
    expect(d.minutes).toBe(30);
    expect(d.totalSeconds).toBe(9000);
    expect(d.formatted).toBe("PT2H30M");
});

// ORDER BY tests

test("Test order by ascending", async () => {
    const runner = new Runner("unwind [3, 1, 2] as x return x order by x");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ x: 1 });
    expect(results[1]).toEqual({ x: 2 });
    expect(results[2]).toEqual({ x: 3 });
});

test("Test order by descending", async () => {
    const runner = new Runner("unwind [3, 1, 2] as x return x order by x desc");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ x: 3 });
    expect(results[1]).toEqual({ x: 2 });
    expect(results[2]).toEqual({ x: 1 });
});

test("Test order by ascending explicit", async () => {
    const runner = new Runner("unwind [3, 1, 2] as x return x order by x asc");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ x: 1 });
    expect(results[1]).toEqual({ x: 2 });
    expect(results[2]).toEqual({ x: 3 });
});

test("Test order by with multiple fields", async () => {
    const runner = new Runner(`
        unwind [{name: 'Alice', age: 30}, {name: 'Bob', age: 25}, {name: 'Alice', age: 25}] as person
        return person.name as name, person.age as age
        order by name asc, age asc
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ name: "Alice", age: 25 });
    expect(results[1]).toEqual({ name: "Alice", age: 30 });
    expect(results[2]).toEqual({ name: "Bob", age: 25 });
});

test("Test order by with strings", async () => {
    const runner = new Runner(
        "unwind ['banana', 'apple', 'cherry'] as fruit return fruit order by fruit"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ fruit: "apple" });
    expect(results[1]).toEqual({ fruit: "banana" });
    expect(results[2]).toEqual({ fruit: "cherry" });
});

test("Test order by with aggregated return", async () => {
    const runner = new Runner(`
        unwind [1, 1, 2, 2, 3, 3] as x
        return x, count(x) as cnt
        order by x desc
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ x: 3, cnt: 2 });
    expect(results[1]).toEqual({ x: 2, cnt: 2 });
    expect(results[2]).toEqual({ x: 1, cnt: 2 });
});

test("Test order by with limit", async () => {
    const runner = new Runner("unwind [3, 1, 4, 1, 5, 9, 2, 6] as x return x order by x limit 3");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ x: 1 });
    expect(results[1]).toEqual({ x: 1 });
    expect(results[2]).toEqual({ x: 2 });
});

test("Test order by with where", async () => {
    const runner = new Runner(
        "unwind [3, 1, 4, 1, 5, 9, 2, 6] as x return x where x > 2 order by x desc"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(5);
    expect(results[0]).toEqual({ x: 9 });
    expect(results[1]).toEqual({ x: 6 });
    expect(results[2]).toEqual({ x: 5 });
    expect(results[3]).toEqual({ x: 4 });
    expect(results[4]).toEqual({ x: 3 });
});

test("Test order by with property access expression", async () => {
    const runner = new Runner(`
        unwind [{name: 'Charlie', age: 30}, {name: 'Alice', age: 25}, {name: 'Bob', age: 35}] as person
        return person.name as name, person.age as age
        order by person.name asc
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ name: "Alice", age: 25 });
    expect(results[1]).toEqual({ name: "Bob", age: 35 });
    expect(results[2]).toEqual({ name: "Charlie", age: 30 });
});

test("Test order by with function expression", async () => {
    const runner = new Runner(`
        unwind ['BANANA', 'apple', 'Cherry'] as fruit
        return fruit
        order by toLower(fruit)
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ fruit: "apple" });
    expect(results[1]).toEqual({ fruit: "BANANA" });
    expect(results[2]).toEqual({ fruit: "Cherry" });
});

test("Test order by with function expression descending", async () => {
    const runner = new Runner(`
        unwind ['BANANA', 'apple', 'Cherry'] as fruit
        return fruit
        order by toLower(fruit) desc
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ fruit: "Cherry" });
    expect(results[1]).toEqual({ fruit: "BANANA" });
    expect(results[2]).toEqual({ fruit: "apple" });
});

test("Test order by with nested function expression", async () => {
    const runner = new Runner(`
        unwind ['Alice', 'Bob', 'ALICE', 'bob'] as name
        return name
        order by string_distance(toLower(name), toLower('alice')) asc
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(4);
    // 'Alice' and 'ALICE' have distance 0 from 'alice', should come first
    expect(results[0].name).toBe("Alice");
    expect(results[1].name).toBe("ALICE");
    // 'Bob' and 'bob' have higher distance from 'alice'
    expect(results[2].name).toBe("Bob");
    expect(results[3].name).toBe("bob");
});

test("Test order by with arithmetic expression", async () => {
    const runner = new Runner(`
        unwind [{a: 3, b: 1}, {a: 1, b: 5}, {a: 2, b: 2}] as item
        return item.a as a, item.b as b
        order by item.a + item.b asc
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ a: 3, b: 1 }); // sum = 4
    expect(results[1]).toEqual({ a: 2, b: 2 }); // sum = 4
    expect(results[2]).toEqual({ a: 1, b: 5 }); // sum = 6
});

test("Test order by expression does not leak synthetic keys", async () => {
    const runner = new Runner(`
        unwind ['B', 'a', 'C'] as x
        return x
        order by toLower(x) asc
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    // Results should only contain 'x', no __orderBy_ keys
    for (const r of results) {
        expect(Object.keys(r)).toEqual(["x"]);
    }
    expect(results[0]).toEqual({ x: "a" });
    expect(results[1]).toEqual({ x: "B" });
    expect(results[2]).toEqual({ x: "C" });
});

test("Test order by with expression and limit", async () => {
    const runner = new Runner(`
        unwind ['BANANA', 'apple', 'Cherry', 'date', 'ELDERBERRY'] as fruit
        return fruit
        order by toLower(fruit) asc
        limit 3
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ fruit: "apple" });
    expect(results[1]).toEqual({ fruit: "BANANA" });
    expect(results[2]).toEqual({ fruit: "Cherry" });
});

test("Test order by with mixed simple and expression fields", async () => {
    const runner = new Runner(`
        unwind [{name: 'Alice', score: 3}, {name: 'Alice', score: 1}, {name: 'Bob', score: 2}] as item
        return item.name as name, item.score as score
        order by name asc, item.score desc
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ name: "Alice", score: 3 }); // Alice, score 3 desc
    expect(results[1]).toEqual({ name: "Alice", score: 1 }); // Alice, score 1 desc
    expect(results[2]).toEqual({ name: "Bob", score: 2 }); // Bob
});

test("Test order by on aggregated WITH sorts groups", async () => {
    const runner = new Runner(`
        unwind [{name: 'Sarah', event: 1}, {name: 'Priya', event: 1}, {name: 'Priya', event: 2}] as row
        with row.name as participant, count(distinct row.event) as meetingCount
        order by meetingCount desc
        return participant, meetingCount
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ participant: "Priya", meetingCount: 2 });
    expect(results[1]).toEqual({ participant: "Sarah", meetingCount: 1 });
});

test("Test order by with limit on aggregated WITH keeps the top group", async () => {
    const runner = new Runner(`
        unwind [{name: 'Sarah', event: 1}, {name: 'Priya', event: 1}, {name: 'Priya', event: 2}] as row
        with row.name as participant, count(distinct row.event) as meetingCount
        order by meetingCount desc
        limit 1
        return participant
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ participant: "Priya" });
});

test("Test order by ascending on aggregated WITH keeps the bottom group", async () => {
    const runner = new Runner(`
        unwind [{name: 'Sarah', event: 1}, {name: 'Priya', event: 1}, {name: 'Priya', event: 2}] as row
        with row.name as participant, count(distinct row.event) as meetingCount
        order by meetingCount asc
        limit 1
        return participant
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ participant: "Sarah" });
});

test("Test order by expression on aggregated WITH", async () => {
    const runner = new Runner(`
        unwind [{name: 'sarah', event: 1}, {name: 'PRIYA', event: 1}, {name: 'bob', event: 7}] as row
        with row.name as participant, count(distinct row.event) as meetingCount
        order by toLower(participant) asc
        return participant
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ participant: "bob" });
    expect(results[1]).toEqual({ participant: "PRIYA" });
    expect(results[2]).toEqual({ participant: "sarah" });
});

test("Test order by expression on aggregated RETURN", async () => {
    const runner = new Runner(`
        unwind [{name: 'sarah', event: 1}, {name: 'PRIYA', event: 1}, {name: 'bob', event: 7}] as row
        return row.name as participant, count(distinct row.event) as meetingCount
        order by toLower(participant) asc
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0].participant).toBe("bob");
    expect(results[1].participant).toBe("PRIYA");
    expect(results[2].participant).toBe("sarah");
});

test("Test order by aggregate expression then expression on aggregated WITH", async () => {
    const runner = new Runner(`
        unwind [{name: 'sarah', event: 1}, {name: 'PRIYA', event: 1}, {name: 'PRIYA', event: 2}, {name: 'bob', event: 7}] as row
        with row.name as participant, count(distinct row.event) as meetingCount
        order by meetingCount desc, toLower(participant) asc
        return participant, meetingCount
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ participant: "PRIYA", meetingCount: 2 });
    expect(results[1]).toEqual({ participant: "bob", meetingCount: 1 });
    expect(results[2]).toEqual({ participant: "sarah", meetingCount: 1 });
});

test("Test limit with order by on aggregated RETURN", async () => {
    const runner = new Runner(`
        unwind [{name: 'First', event: 1}, {name: 'Winner', event: 2}, {name: 'Winner', event: 3}] as row
        return row.name as participant, count(distinct row.event) as meetingCount
        order by meetingCount desc
        limit 1
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ participant: "Winner", meetingCount: 2 });
});

test("Test limit without order by on aggregated RETURN", async () => {
    const runner = new Runner(`
        unwind [1, 1, 2, 2, 3, 3] as x
        return x, count(x) as cnt
        limit 2
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
});

test("Test limit larger than group count on aggregated RETURN", async () => {
    const runner = new Runner(`
        unwind [1, 1, 2, 2] as x
        return x, count(x) as cnt
        order by x asc
        limit 10
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ x: 1, cnt: 2 });
    expect(results[1]).toEqual({ x: 2, cnt: 2 });
});

test("Test un-aliased property access keeps its column name", async () => {
    const runner = new Runner("unwind [{a: 1, b: 2}] as r return r.a, r.b");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ "r.a": 1, "r.b": 2 });
});

test("Test un-aliased nested property access keeps its column name", async () => {
    const runner = new Runner("unwind [{a: {b: 7}}] as r return r.a.b");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ "r.a.b": 7 });
});

test("Test un-nameable expressions still fall back to exprN", async () => {
    const runner = new Runner("unwind [{a: 1}] as r return r.a + 1, r['a'], 42");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(Object.keys(results[0])).toEqual(["expr0", "expr1", "expr2"]);
});

test("Test delete virtual node operation", async () => {
    const db = Database.getInstance();
    // Create a virtual node first
    const create = new Runner(`
        CREATE VIRTUAL (:DeleteTestPerson) AS {
            unwind [
                {id: 1, name: 'Person 1'},
                {id: 2, name: 'Person 2'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `);
    await create.run();
    expect(db.getNode(new Node(null, "DeleteTestPerson"))).not.toBeNull();

    // Delete the virtual node
    const del = new Runner("DELETE VIRTUAL (:DeleteTestPerson)");
    await del.run();
    expect(del.results.length).toBe(0);
    expect(db.getNode(new Node(null, "DeleteTestPerson"))).toBeNull();
});

test("Test delete virtual node then match throws", async () => {
    // Create a virtual node
    const create = new Runner(`
        CREATE VIRTUAL (:DeleteMatchPerson) AS {
            unwind [{id: 1, name: 'Alice'}] as record
            RETURN record.id as id, record.name as name
        }
    `);
    await create.run();

    // Verify it can be matched
    const match1 = new Runner("MATCH (n:DeleteMatchPerson) RETURN n");
    await match1.run();
    expect(match1.results.length).toBe(1);

    // Delete the virtual node
    const del = new Runner("DELETE VIRTUAL (:DeleteMatchPerson)");
    await del.run();

    // Matching should now throw since the node is gone
    const match2 = new Runner("MATCH (n:DeleteMatchPerson) RETURN n");
    await expect(match2.run()).rejects.toThrow();
});

test("Test delete virtual relationship operation", async () => {
    const db = Database.getInstance();
    // Create virtual nodes and relationship
    await new Runner(`
        CREATE VIRTUAL (:DelRelUser) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();

    await new Runner(`
        CREATE VIRTUAL (:DelRelUser)-[:DEL_KNOWS]-(:DelRelUser) AS {
            unwind [
                {left_id: 1, right_id: 2}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();

    // Verify relationship exists
    const rel = new Relationship();
    rel.type = "DEL_KNOWS";
    expect(db.getRelationship(rel)).not.toBeNull();

    // Delete the virtual relationship
    const del = new Runner("DELETE VIRTUAL (:DelRelUser)-[:DEL_KNOWS]-(:DelRelUser)");
    await del.run();
    expect(del.results.length).toBe(0);
    expect(db.getRelationship(rel)).toBeNull();
});

test("Test delete virtual node leaves other nodes intact", async () => {
    const db = Database.getInstance();
    // Create two virtual node types
    await new Runner(`
        CREATE VIRTUAL (:KeepNode) AS {
            unwind [{id: 1, name: 'Keep'}] as record
            RETURN record.id as id, record.name as name
        }
    `).run();

    await new Runner(`
        CREATE VIRTUAL (:RemoveNode) AS {
            unwind [{id: 2, name: 'Remove'}] as record
            RETURN record.id as id, record.name as name
        }
    `).run();

    expect(db.getNode(new Node(null, "KeepNode"))).not.toBeNull();
    expect(db.getNode(new Node(null, "RemoveNode"))).not.toBeNull();

    // Delete only one
    await new Runner("DELETE VIRTUAL (:RemoveNode)").run();

    // The other should still exist
    expect(db.getNode(new Node(null, "KeepNode"))).not.toBeNull();
    expect(db.getNode(new Node(null, "RemoveNode"))).toBeNull();

    // The remaining node can still be matched
    const match = new Runner("MATCH (n:KeepNode) RETURN n");
    await match.run();
    expect(match.results.length).toBe(1);
    expect(match.results[0].n.name).toBe("Keep");
});

test("Test RETURN alias shadowing graph variable in same RETURN clause", async () => {
    // Create User nodes with displayName, jobTitle, and department
    await new Runner(`
        CREATE VIRTUAL (:MentorUser) AS {
            UNWIND [
                {id: 1, displayName: 'Alice Smith', jobTitle: 'Senior Engineer', department: 'Engineering'},
                {id: 2, displayName: 'Bob Jones', jobTitle: 'Staff Engineer', department: 'Engineering'},
                {id: 3, displayName: 'Chloe Dubois', jobTitle: 'Junior Engineer', department: 'Engineering'}
            ] AS record
            RETURN record.id AS id, record.displayName AS displayName, record.jobTitle AS jobTitle, record.department AS department
        }
    `).run();

    // Create MENTORS relationships
    await new Runner(`
        CREATE VIRTUAL (:MentorUser)-[:MENTORS]-(:MentorUser) AS {
            UNWIND [
                {left_id: 1, right_id: 3},
                {left_id: 2, right_id: 3}
            ] AS record
            RETURN record.left_id AS left_id, record.right_id AS right_id
        }
    `).run();

    // This query aliases mentor.displayName AS mentor, which shadows the graph variable "mentor".
    // Subsequent expressions mentor.jobTitle and mentor.department should still reference the graph node.
    const runner = new Runner(`
        MATCH (mentor:MentorUser)-[:MENTORS]->(mentee:MentorUser)
        WHERE mentee.displayName = "Chloe Dubois"
        RETURN mentor.displayName AS mentor, mentor.jobTitle AS mentorJobTitle, mentor.department AS mentorDepartment
    `);
    await runner.run();
    const results = runner.results;

    expect(results.length).toBe(2);
    expect(results[0]).toEqual({
        mentor: "Alice Smith",
        mentorJobTitle: "Senior Engineer",
        mentorDepartment: "Engineering",
    });
    expect(results[1]).toEqual({
        mentor: "Bob Jones",
        mentorJobTitle: "Staff Engineer",
        mentorDepartment: "Engineering",
    });
});

test("Test ORDER BY property of alias-shadowed MATCH variable", async () => {
    // Regression: ORDER BY peer.name where the projection peer.name AS peer
    // shadows a variable bound by a chained MATCH must still resolve peer
    // to the matched node, not the projected scalar.
    await new Runner(`
        CREATE VIRTUAL (:OrderShadowEmp) AS {
            unwind [
                {id: 'alice', name: 'Zoe',   title: 'Eng'},
                {id: 'carol', name: 'Carol', title: 'Eng'},
                {id: 'dave',  name: 'Anna',  title: 'Eng'},
                {id: 'bob',   name: 'Bob',   title: 'Mgr'}
            ] as r
            RETURN r.id as id, r.name as name, r.title as title
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:OrderShadowEmp)-[:REPORTS_TO]-(:OrderShadowEmp) AS {
            unwind [
                {left_id: 'alice', right_id: 'bob'},
                {left_id: 'carol', right_id: 'bob'},
                {left_id: 'dave',  right_id: 'bob'}
            ] as r
            RETURN r.left_id as left_id, r.right_id as right_id
        }
    `).run();
    const runner = new Runner(`
        MATCH (u:OrderShadowEmp {name: 'Zoe'})-[:REPORTS_TO]->(mgr:OrderShadowEmp)
        MATCH (mgr)<-[:REPORTS_TO]-(peer:OrderShadowEmp)
        RETURN mgr.name AS manager, peer.name AS peer, peer.title
        ORDER BY peer.name
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ manager: "Bob", peer: "Anna", "peer.title": "Eng" });
    expect(results[1]).toEqual({ manager: "Bob", peer: "Carol", "peer.title": "Eng" });
    expect(results[2]).toEqual({ manager: "Bob", peer: "Zoe", "peer.title": "Eng" });
});

test("Test chained optional match with null intermediate node", async () => {
    // Create a chain: A -> B -> C (C has no outgoing REPORTS_TO)
    await new Runner(`
        CREATE VIRTUAL (:Employee) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'},
                {id: 3, name: 'Charlie'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Employee)-[:REPORTS_TO]-(:Employee) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();

    // Alice -> Bob -> Charlie -> null -> null
    // m1=Bob, m2=Charlie, m3=null, m4=null (should not crash)
    const runner = new Runner(`
        MATCH (u:Employee)
        WHERE u.name = "Alice"
        OPTIONAL MATCH (u)-[:REPORTS_TO]->(m1:Employee)
        OPTIONAL MATCH (m1)-[:REPORTS_TO]->(m2:Employee)
        OPTIONAL MATCH (m2)-[:REPORTS_TO]->(m3:Employee)
        OPTIONAL MATCH (m3)-[:REPORTS_TO]->(m4:Employee)
        RETURN
            u.name AS user,
            m1.name AS manager1,
            m2.name AS manager2,
            m3.name AS manager3,
            m4.name AS manager4
    `);
    await runner.run();
    const results = runner.results;

    expect(results.length).toBe(1);
    expect(results[0].user).toBe("Alice");
    expect(results[0].manager1).toBe("Bob");
    expect(results[0].manager2).toBe("Charlie");
    expect(results[0].manager3).toBeNull();
    expect(results[0].manager4).toBeNull();
});

test("Test chained optional match all null from first optional", async () => {
    // Create nodes with no relationships
    await new Runner(`
        CREATE VIRTUAL (:Worker) AS {
            unwind [
                {id: 1, name: 'Solo'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Worker)-[:MANAGES]-(:Worker) AS {
            unwind [] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();

    // Solo has no MANAGES relationship at all
    // m1=null, m2=null, m3=null
    const runner = new Runner(`
        MATCH (u:Worker)
        OPTIONAL MATCH (u)-[:MANAGES]->(m1:Worker)
        OPTIONAL MATCH (m1)-[:MANAGES]->(m2:Worker)
        OPTIONAL MATCH (m2)-[:MANAGES]->(m3:Worker)
        RETURN
            u.name AS user,
            m1.name AS mgr1,
            m2.name AS mgr2,
            m3.name AS mgr3
    `);
    await runner.run();
    const results = runner.results;

    expect(results.length).toBe(1);
    expect(results[0].user).toBe("Solo");
    expect(results[0].mgr1).toBeNull();
    expect(results[0].mgr2).toBeNull();
    expect(results[0].mgr3).toBeNull();
});

test("Test chained optional match with mixed null and non-null paths", async () => {
    // Two starting nodes: one with full chain, one with partial
    await new Runner(`
        CREATE VIRTUAL (:Staff) AS {
            unwind [
                {id: 1, name: 'Dev'},
                {id: 2, name: 'Lead'},
                {id: 3, name: 'Director'},
                {id: 4, name: 'Intern'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Staff)-[:REPORTS_TO]-(:Staff) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();

    // Dev -> Lead -> Director -> null
    // Intern -> null -> null -> null
    const runner = new Runner(`
        MATCH (u:Staff)
        WHERE u.name = "Dev" OR u.name = "Intern"
        OPTIONAL MATCH (u)-[:REPORTS_TO]->(m1:Staff)
        OPTIONAL MATCH (m1)-[:REPORTS_TO]->(m2:Staff)
        OPTIONAL MATCH (m2)-[:REPORTS_TO]->(m3:Staff)
        RETURN
            u.name AS user,
            m1.name AS mgr1,
            m2.name AS mgr2,
            m3.name AS mgr3
    `);
    await runner.run();
    const results = runner.results;

    expect(results.length).toBe(2);
    // Dev's chain
    const dev = results.find((r: any) => r.user === "Dev");
    expect(dev.mgr1).toBe("Lead");
    expect(dev.mgr2).toBe("Director");
    expect(dev.mgr3).toBeNull();
    // Intern's chain
    const intern = results.find((r: any) => r.user === "Intern");
    expect(intern.mgr1).toBeNull();
    expect(intern.mgr2).toBeNull();
    expect(intern.mgr3).toBeNull();
});

test("Test create virtual node with filter pass-down and args access within definition", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Node) AS {
            return coalesce($id, 0) AS id
        }
    `).run();

    const runner = new Runner(`
        match (n:Node {id: 42})
        return n.id AS id
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ id: 42 });
});

test("Test top-level parameter without a value fails at run time", async () => {
    const runner = new Runner("RETURN $id AS id");
    await expect(runner.run()).rejects.toThrow("Missing value for parameter $id");
});

test("Test filter pass-down with multiple properties", async () => {
    await new Runner(`
        CREATE VIRTUAL (:MultiPropNode) AS {
            return coalesce($id, 0) AS id, coalesce($name, 'default') AS name
        }
    `).run();

    const runner = new Runner(`
        match (n:MultiPropNode {id: 7, name: 'Alice'})
        return n.id AS id, n.name AS name
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ id: 7, name: "Alice" });
});

test("Test filter pass-down with no constraints uses defaults", async () => {
    await new Runner(`
        CREATE VIRTUAL (:DefaultNode) AS {
            unwind [{id: 1, name: 'A'}, {id: 2, name: 'B'}] as record
            return coalesce($id, record.id) AS id, coalesce($name, record.name) AS name
        }
    `).run();

    // No constraints: returns all rows with defaults
    const runner = new Runner(`
        match (n:DefaultNode)
        return n.id AS id, n.name AS name
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ id: 1, name: "A" });
    expect(results[1]).toEqual({ id: 2, name: "B" });
});

test("Test filter pass-down from WHERE clause equality predicate", async () => {
    await new Runner(`
        CREATE VIRTUAL (:WhereNode) AS {
            return coalesce($id, 0) AS id
        }
    `).run();

    const runner = new Runner(`
        match (n:WhereNode)
        where n.id = 99
        return n.id AS id
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ id: 99 });
});

test("Test filter pass-down from WHERE clause with AND predicates", async () => {
    await new Runner(`
        CREATE VIRTUAL (:WhereAndNode) AS {
            return coalesce($id, 0) AS id, coalesce($name, 'default') AS name
        }
    `).run();

    const runner = new Runner(`
        match (n:WhereAndNode)
        where n.id = 5 and n.name = 'Bob'
        return n.id AS id, n.name AS name
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ id: 5, name: "Bob" });
});

test("Test filter pass-down from WHERE clause reversed equality", async () => {
    await new Runner(`
        CREATE VIRTUAL (:WhereRevNode) AS {
            return coalesce($id, 0) AS id
        }
    `).run();

    // value = n.prop (reversed order)
    const runner = new Runner(`
        match (n:WhereRevNode)
        where 77 = n.id
        return n.id AS id
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ id: 77 });
});

test("Test filter pass-down inline properties take precedence over WHERE", async () => {
    await new Runner(`
        CREATE VIRTUAL (:PrecedenceNode) AS {
            return coalesce($id, 0) AS id
        }
    `).run();

    // Inline {id: 10} should take precedence; WHERE n.id = 10 is also present
    const runner = new Runner(`
        match (n:PrecedenceNode {id: 10})
        where n.id = 10
        return n.id AS id
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ id: 10 });
});

test("Test filter pass-down does not extract non-equality WHERE predicates", async () => {
    await new Runner(`
        CREATE VIRTUAL (:NonEqNode) AS {
            unwind range(1, 10) as i
            return i AS id
        }
    `).run();

    // Greater-than should NOT be extracted as a pass-down parameter
    const runner = new Runner(`
        match (n:NonEqNode)
        where n.id > 5
        return n.id AS id
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(5);
    expect(results[0]).toEqual({ id: 6 });
    expect(results[4]).toEqual({ id: 10 });
});

test("Test filter pass-down with $args map access", async () => {
    await new Runner(`
        CREATE VIRTUAL (:ArgsMapNode) AS {
            return coalesce($args.id, 0) AS id
        }
    `).run();

    const runner = new Runner(`
        match (n:ArgsMapNode {id: 123})
        return n.id AS id
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ id: 123 });
});

test("Test filter pass-down for virtual relationship", async () => {
    await new Runner(`
        CREATE VIRTUAL (:RelPerson) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'},
                {id: 3, name: 'Charlie'}
            ] as record
            return record.id AS id, record.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:RelPerson)-[:REL_KNOWS]-(:RelPerson) AS {
            unwind [
                {left_id: 1, right_id: 2, since: coalesce($since, 2020)},
                {left_id: 2, right_id: 3, since: coalesce($since, 2021)}
            ] as record
            return record.left_id AS left_id, record.right_id AS right_id, record.since AS since
        }
    `).run();

    const runner = new Runner(`
        match (a:RelPerson)-[r:REL_KNOWS {since: 2020}]->(b:RelPerson)
        return a.name AS from, b.name AS to, r.since AS since
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    // Both relationships get since=2020 because $since=2020 was passed down
    expect(results[0]).toEqual({ from: "Alice", to: "Bob", since: 2020 });
    expect(results[1]).toEqual({ from: "Bob", to: "Charlie", since: 2020 });
});

test("Test filter pass-down with WHERE and mixed AND/non-equality", async () => {
    await new Runner(`
        CREATE VIRTUAL (:MixedWhereNode) AS {
            unwind range(1, 20) as i
            return coalesce($category, 'all') as category, i AS id
        }
    `).run();

    // Only category = 'special' is extracted as pass-down; id > 15 is a post-filter
    const runner = new Runner(`
        match (n:MixedWhereNode)
        where n.category = 'special' and n.id > 15
        return n.category AS category, n.id AS id
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(5);
    for (const r of results) {
        expect(r.category).toBe("special");
        expect(r.id).toBeGreaterThan(15);
    }
});

test("Test filter pass-down with WHERE OR does not extract predicates", async () => {
    await new Runner(`
        CREATE VIRTUAL (:OrWhereNode) AS {
            unwind [{id: 1}, {id: 2}, {id: 3}] as record
            return record.id AS id
        }
    `).run();

    // OR predicates should NOT be extracted (could match either side)
    const runner = new Runner(`
        match (n:OrWhereNode)
        where n.id = 1 or n.id = 3
        return n.id AS id
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ id: 1 });
    expect(results[1]).toEqual({ id: 3 });
});

test("Test virtual node with dynamic API filtering via parameter pass-down", async () => {
    const http = require("http");
    const server = http.createServer((req: any, res: any) => {
        const id = Number(req.url.split("/").pop());
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ id, title: `todo ${id}`, completed: id % 2 === 1, userId: 1 }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    try {
        // Create a virtual node that loads a specific todo from the API
        // based on the $id parameter passed down from the MATCH constraint.
        await new Runner(`
            CREATE VIRTUAL (:Todo) AS {
                load json from f"${baseUrl}/todos/{coalesce($id, 1)}" as todo
                return todo.id AS id, todo.title AS title, todo.completed AS completed, todo.userId AS userId
            }
        `).run();

        // Query a specific todo by ID: the $id parameter is passed to the API URL
        const runner = new Runner(`
            match (t:Todo {id: 3})
            return t.id AS id, t.title AS title, t.completed AS completed, t.userId AS userId
        `);
        await runner.run();
        const results = runner.results;
        expect(results.length).toBe(1);
        expect(results[0].id).toBe(3);
        expect(typeof results[0].title).toBe("string");
        expect(typeof results[0].completed).toBe("boolean");
        expect(typeof results[0].userId).toBe("number");
    } finally {
        await new Runner("DELETE VIRTUAL (:Todo)").run();
        await new Promise((resolve) => server.close(resolve));
    }
});

// ============================================================
// Multi-statement support tests
// ============================================================

test("Test multi-statement with create and match", async () => {
    const runner = new Runner(`
        CREATE VIRTUAL (:MultiStmtPerson) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'}
            ] as record
            RETURN record.id as id, record.name as name
        };
        MATCH (n:MultiStmtPerson) RETURN n.name AS name
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ name: "Alice" });
    expect(results[1]).toEqual({ name: "Bob" });
});

test("Test multi-statement with multiple creates and match", async () => {
    const runner = new Runner(`
        CREATE VIRTUAL (:MultiCity) AS {
            unwind [
                {id: 1, name: 'NYC'},
                {id: 2, name: 'LA'}
            ] as record
            RETURN record.id as id, record.name as name
        };
        CREATE VIRTUAL (:MultiCity)-[:MULTI_ROUTE]-(:MultiCity) AS {
            unwind [
                {left_id: 1, right_id: 2}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        };
        MATCH (a:MultiCity)-[:MULTI_ROUTE]->(b:MultiCity)
        RETURN a.name AS from, b.name AS to
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ from: "NYC", to: "LA" });
});

test("Test multi-statement with only create statements", async () => {
    const runner = new Runner(`
        CREATE VIRTUAL (:MultiOnlyA) AS {
            unwind [{id: 1, name: 'A'}] as record
            RETURN record.id as id, record.name as name
        };
        CREATE VIRTUAL (:MultiOnlyB) AS {
            unwind [{id: 1, name: 'B'}] as record
            RETURN record.id as id, record.name as name
        }
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(0);

    // Verify both nodes were created
    const matchA = new Runner("MATCH (n:MultiOnlyA) RETURN n.name AS name");
    await matchA.run();
    expect(matchA.results.length).toBe(1);
    expect(matchA.results[0]).toEqual({ name: "A" });

    const matchB = new Runner("MATCH (n:MultiOnlyB) RETURN n.name AS name");
    await matchB.run();
    expect(matchB.results.length).toBe(1);
    expect(matchB.results[0]).toEqual({ name: "B" });
});

test("Test multi-statement rejects retrieval before last", () => {
    expect(() => {
        new Runner(`
            RETURN 1 AS x;
            CREATE VIRTUAL (:ShouldFail) AS {
                RETURN 1 AS id
            }
        `);
    }).toThrow(
        "Only CREATE, DELETE, DROP, REFRESH, LET, UPDATE, and MERGE statements can appear before the last statement in a multi-statement query"
    );
});

test("Test multi-statement rejects match before last", () => {
    expect(() => {
        new Runner(`
            MATCH (n:Foo) RETURN n;
            CREATE VIRTUAL (:ShouldFail2) AS {
                RETURN 1 AS id
            }
        `);
    }).toThrow();
});

test("Test multi-statement with trailing semicolon", async () => {
    const runner = new Runner(`
        CREATE VIRTUAL (:TrailingSemiNode) AS {
            RETURN 1 AS id
        };
    `);
    await runner.run();
    expect(runner.results.length).toBe(0);
});

test("Test single statement still works (no semicolons)", async () => {
    const runner = new Runner("RETURN 1 + 2 AS sum");
    await runner.run();
    expect(runner.results.length).toBe(1);
    expect(runner.results[0]).toEqual({ sum: 3 });
});

test("Test semicolon inside string is not a delimiter", async () => {
    const runner = new Runner('RETURN "hello; world" AS msg');
    await runner.run();
    expect(runner.results.length).toBe(1);
    expect(runner.results[0]).toEqual({ msg: "hello; world" });
});

test("Test semicolon inside sub-query braces is not a delimiter", async () => {
    // Semicolons inside {} should not split the statement
    const runner = new Runner(`
        CREATE VIRTUAL (:BraceTestNode) AS {
            RETURN 1 AS id
        };
        MATCH (n:BraceTestNode) RETURN n.id AS id
    `);
    await runner.run();
    expect(runner.results.length).toBe(1);
    expect(runner.results[0]).toEqual({ id: 1 });
});

test("Test multi-statement with delete and create", async () => {
    // Create a node, then delete it and create a new one in a multi-statement
    await new Runner(`
        CREATE VIRTUAL (:DelCreateOld) AS {
            RETURN 1 AS id, 'old' AS name
        }
    `).run();

    const runner = new Runner(`
        DELETE VIRTUAL (:DelCreateOld);
        CREATE VIRTUAL (:DelCreateNew) AS {
            RETURN 1 AS id, 'new' AS name
        };
        MATCH (n:DelCreateNew) RETURN n.name AS name
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ name: "new" });
});

// ============================================================
// Metadata tests
// ============================================================

test("Test metadata for simple return query", async () => {
    const runner = new Runner("RETURN 1 AS x");
    await runner.run();
    const meta = runner.metadata;
    expect(meta.virtual_nodes_created).toBe(0);
    expect(meta.virtual_relationships_created).toBe(0);
    expect(meta.virtual_nodes_deleted).toBe(0);
    expect(meta.virtual_relationships_deleted).toBe(0);
});

test("Test metadata for single create node", async () => {
    const runner = new Runner(`
        CREATE VIRTUAL (:MetaTestNode) AS {
            RETURN 1 AS id
        }
    `);
    const meta = runner.metadata;
    expect(meta.virtual_nodes_created).toBe(1);
    expect(meta.virtual_relationships_created).toBe(0);
    expect(meta.virtual_nodes_deleted).toBe(0);
    expect(meta.virtual_relationships_deleted).toBe(0);
});

test("Test metadata for create node and relationship", async () => {
    const runner = new Runner(`
        CREATE VIRTUAL (:MetaNodeA) AS {
            unwind [{id: 1}, {id: 2}] as record
            RETURN record.id AS id
        };
        CREATE VIRTUAL (:MetaNodeA)-[:META_REL]-(:MetaNodeA) AS {
            unwind [{left_id: 1, right_id: 2}] as record
            RETURN record.left_id AS left_id, record.right_id AS right_id
        }
    `);
    const meta = runner.metadata;
    expect(meta.virtual_nodes_created).toBe(1);
    expect(meta.virtual_relationships_created).toBe(1);
    expect(meta.virtual_nodes_deleted).toBe(0);
    expect(meta.virtual_relationships_deleted).toBe(0);
});

test("Test metadata for delete operations", async () => {
    await new Runner(`
        CREATE VIRTUAL (:MetaDelNode) AS {
            RETURN 1 AS id
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:MetaDelNode)-[:META_DEL_REL]-(:MetaDelNode) AS {
            unwind [{left_id: 1, right_id: 1}] as record
            RETURN record.left_id AS left_id, record.right_id AS right_id
        }
    `).run();

    const runner = new Runner(`
        DELETE VIRTUAL (:MetaDelNode)-[:META_DEL_REL]-(:MetaDelNode);
        DELETE VIRTUAL (:MetaDelNode)
    `);
    const meta = runner.metadata;
    expect(meta.virtual_nodes_created).toBe(0);
    expect(meta.virtual_relationships_created).toBe(0);
    expect(meta.virtual_nodes_deleted).toBe(1);
    expect(meta.virtual_relationships_deleted).toBe(1);
});

test("Test metadata for mixed create, delete, and query", async () => {
    const runner = new Runner(`
        CREATE VIRTUAL (:MetaMixedNode) AS {
            unwind [{id: 1, name: 'X'}, {id: 2, name: 'Y'}] as record
            RETURN record.id AS id, record.name AS name
        };
        CREATE VIRTUAL (:MetaMixedNode)-[:META_MIXED_REL]-(:MetaMixedNode) AS {
            unwind [{left_id: 1, right_id: 2}] as record
            RETURN record.left_id AS left_id, record.right_id AS right_id
        };
        MATCH (a:MetaMixedNode)-[:META_MIXED_REL]->(b:MetaMixedNode)
        RETURN a.name AS from, b.name AS to
    `);
    await runner.run();
    const meta = runner.metadata;
    expect(meta.virtual_nodes_created).toBe(1);
    expect(meta.virtual_relationships_created).toBe(1);
    expect(meta.virtual_nodes_deleted).toBe(0);
    expect(meta.virtual_relationships_deleted).toBe(0);
    expect(runner.results.length).toBe(1);
    expect(runner.results[0]).toEqual({ from: "X", to: "Y" });
});

test("Test metadata is a copy and not mutable", () => {
    const runner = new Runner("RETURN 1 AS x");
    const meta1 = runner.metadata;
    meta1.virtual_nodes_created = 999;
    const meta2 = runner.metadata;
    expect(meta2.virtual_nodes_created).toBe(0);
});

test("Test metadata available before run", () => {
    const runner = new Runner(`
        CREATE VIRTUAL (:MetaBeforeRun) AS {
            RETURN 1 AS id
        }
    `);
    // Metadata is available before run() is called
    const meta = runner.metadata;
    expect(meta.virtual_nodes_created).toBe(1);
});

test("Test virtual org chart example", async () => {
    const runner = new Runner(`
        CREATE VIRTUAL (:OrgEmployee) AS {
            UNWIND [
                {id: 1, name: 'Sara Chen',       jobTitle: 'CEO',                 department: 'Executive',   phone: '+1-555-0100', skills: ['Strategy', 'Leadership', 'Finance']},
                {id: 2, name: 'Marcus Rivera',   jobTitle: 'VP of Engineering',   department: 'Engineering', phone: '+1-555-0201', skills: ['Architecture', 'Cloud', 'Mentoring']},
                {id: 3, name: 'Priya Patel',     jobTitle: 'VP of Product',       department: 'Product',     phone: '+1-555-0301', skills: ['Roadmapping', 'Analytics', 'UX']},
                {id: 4, name: 'James Brooks',     jobTitle: 'Senior Engineer',     department: 'Engineering', phone: '+1-555-0202', skills: ['TypeScript', 'Python', 'GraphQL']},
                {id: 5, name: 'Lin Zhang',       jobTitle: 'Senior Engineer',     department: 'Engineering', phone: '+1-555-0203', skills: ['Rust', 'Systems', 'DevOps']},
                {id: 6, name: 'Amara Johnson',   jobTitle: 'Product Manager',     department: 'Product',     phone: '+1-555-0302', skills: ['Scrum', 'Data Analysis', 'Stakeholder Mgmt']},
                {id: 7, name: 'Tomás García',    jobTitle: 'Software Engineer',   department: 'Engineering', phone: '+1-555-0204', skills: ['React', 'TypeScript', 'Testing']},
                {id: 8, name: 'Fatima Al-Sayed', jobTitle: 'Software Engineer',   department: 'Engineering', phone: '+1-555-0205', skills: ['Python', 'ML', 'Data Pipelines']}
            ] AS record
            RETURN record.id AS id, record.name AS name, record.jobTitle AS jobTitle,
                   record.department AS department, record.phone AS phone, record.skills AS skills
        };
        CREATE VIRTUAL (:OrgEmployee)-[:ORG_REPORTS_TO]-(:OrgEmployee) AS {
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
        MATCH (e:OrgEmployee)
        OPTIONAL MATCH (e)-[:ORG_REPORTS_TO]->(mgr:OrgEmployee)
        RETURN
            e.name           AS employee,
            e.jobTitle       AS title,
            e.department     AS department,
            e.phone          AS phone,
            e.skills         AS skills,
            mgr.name         AS reportsTo
        ORDER BY e.department, e.name
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(8);

    // CEO has no manager
    const ceo = results.find((r: any) => r.employee === "Sara Chen");
    expect(ceo).toBeDefined();
    expect(ceo.title).toBe("CEO");
    expect(ceo.department).toBe("Executive");
    expect(ceo.reportsTo).toBeNull();
    expect(ceo.skills).toEqual(["Strategy", "Leadership", "Finance"]);

    // VP of Engineering reports to CEO
    const vpe = results.find((r: any) => r.employee === "Marcus Rivera");
    expect(vpe.reportsTo).toBe("Sara Chen");

    // Leaf employee
    const tomas = results.find((r: any) => r.employee === "Tomás García");
    expect(tomas.reportsTo).toBe("James Brooks");
    expect(tomas.phone).toBe("+1-555-0204");
});

test("Test virtual org chart direct reports query", async () => {
    // Uses the OrgEmployee/ORG_REPORTS_TO graph created above
    const runner = new Runner(`
        MATCH (dr:OrgEmployee)-[:ORG_REPORTS_TO]->(mgr:OrgEmployee)
        RETURN mgr.name AS manager, collect(dr.name) AS directReports
        ORDER BY manager
    `);
    await runner.run();
    const results = runner.results;
    // Only managers with direct reports appear (Sara, Marcus, James, Priya)
    expect(results.length).toBe(4);
    const sara = results.find((r: any) => r.manager === "Sara Chen");
    expect(sara.directReports).toContain("Marcus Rivera");
    expect(sara.directReports).toContain("Priya Patel");
    const marcus = results.find((r: any) => r.manager === "Marcus Rivera");
    expect(marcus.directReports).toContain("James Brooks");
    expect(marcus.directReports).toContain("Lin Zhang");
});

test("Test virtual org chart management chain query", async () => {
    // Uses the OrgEmployee/ORG_REPORTS_TO graph created above
    const runner = new Runner(`
        MATCH (e:OrgEmployee)-[:ORG_REPORTS_TO*1..]->(mgr:OrgEmployee)
        WHERE e.name = 'Tomás García'
        RETURN e.name AS employee, collect(mgr.name) AS managementChain
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0].employee).toBe("Tomás García");
    expect(results[0].managementChain).toEqual(["James Brooks", "Marcus Rivera", "Sara Chen"]);
});

// ============================================================
// Local file loading tests (file:// protocol)
// ============================================================

test("Test load json from local file", async () => {
    const fs = require("fs");
    const path = require("path");
    const os = require("os");
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "flowquery-test-"));
    const filePath = path.join(tmpDir, "data.json");
    fs.writeFileSync(
        filePath,
        JSON.stringify([
            { id: 1, name: "Alice" },
            { id: 2, name: "Bob" },
        ])
    );
    try {
        const fileUri = "file://" + filePath.replace(/\\/g, "/");
        const runner = new Runner(`load json from "${fileUri}" as item return item`);
        await runner.run();
        const results = runner.results;
        expect(results.length).toBe(2);
        expect(results[0]).toEqual({ item: { id: 1, name: "Alice" } });
        expect(results[1]).toEqual({ item: { id: 2, name: "Bob" } });
    } finally {
        fs.unlinkSync(filePath);
        fs.rmdirSync(tmpDir);
    }
});

test("Test load json object from local file", async () => {
    const fs = require("fs");
    const path = require("path");
    const os = require("os");
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "flowquery-test-"));
    const filePath = path.join(tmpDir, "data.json");
    fs.writeFileSync(filePath, JSON.stringify({ name: "Alice", age: 30 }));
    try {
        const fileUri = "file://" + filePath.replace(/\\/g, "/");
        const runner = new Runner(
            `load json from "${fileUri}" as data return data.name as name, data.age as age`
        );
        await runner.run();
        const results = runner.results;
        expect(results.length).toBe(1);
        expect(results[0]).toEqual({ name: "Alice", age: 30 });
    } finally {
        fs.unlinkSync(filePath);
        fs.rmdirSync(tmpDir);
    }
});

test("Test load text from local file", async () => {
    const fs = require("fs");
    const path = require("path");
    const os = require("os");
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "flowquery-test-"));
    const filePath = path.join(tmpDir, "data.txt");
    fs.writeFileSync(filePath, "hello world");
    try {
        const fileUri = "file://" + filePath.replace(/\\/g, "/");
        const runner = new Runner(`load text from "${fileUri}" as content return content`);
        await runner.run();
        const results = runner.results;
        expect(results.length).toBe(1);
        expect(results[0]).toEqual({ content: "hello world" });
    } finally {
        fs.unlinkSync(filePath);
        fs.rmdirSync(tmpDir);
    }
});

test("Test load json from nonexistent local file throws error", async () => {
    const runner = new Runner(
        'load json from "file:///nonexistent/path/data.json" as data return data'
    );
    await expect(runner.run()).rejects.toThrow(
        "Failed to load data from file:///nonexistent/path/data.json"
    );
});

test("Test load json from local file with f-string path", async () => {
    const fs = require("fs");
    const path = require("path");
    const os = require("os");
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "flowquery-test-"));
    const filePath = path.join(tmpDir, "data.json");
    fs.writeFileSync(filePath, JSON.stringify([{ value: 42 }]));
    try {
        const dirUri = "file://" + tmpDir.replace(/\\/g, "/");
        const runner = new Runner(
            `with "${dirUri}" as dir load json from f"{dir}/data.json" as item return item.value as value`
        );
        await runner.run();
        const results = runner.results;
        expect(results.length).toBe(1);
        expect(results[0]).toEqual({ value: 42 });
    } finally {
        fs.unlinkSync(filePath);
        fs.rmdirSync(tmpDir);
    }
});

describe("Load policy", () => {
    const fs = require("fs");
    const path = require("path");
    const os = require("os");
    const http = require("http");

    afterEach(() => resetLoadPolicy());

    test("rejects non-http(s) URL schemes", async () => {
        const runner = new Runner('load json from "ftp://example.com/data.json" as d return d');
        await expect(runner.run()).rejects.toThrow("URL scheme 'ftp:' is not allowed");
    });

    test("treats undefined policy fields as defaults", async () => {
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "flowquery-test-"));
        const filePath = path.join(tmpDir, "data.json");
        fs.writeFileSync(filePath, JSON.stringify({ ok: true }));
        try {
            setLoadPolicy({
                allowedSchemes: undefined,
                fileRoot: undefined,
                validateUrl: undefined,
            });
            const fileUri = "file://" + filePath.replace(/\\/g, "/");
            const runner = new Runner(`load json from "${fileUri}" as d return d.ok as ok`);
            await runner.run();
            expect(runner.results).toEqual([{ ok: true }]);
        } finally {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }
    });

    test("rejects file access when files are disabled", async () => {
        setLoadPolicy({ allowFiles: false });
        const runner = new Runner('load json from "file:///tmp/data.json" as d return d');
        await expect(runner.run()).rejects.toThrow("Loading local files is disabled");
    });

    test("confines file access to the file root", async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "flowquery-root-"));
        const outside = fs.mkdtempSync(path.join(os.tmpdir(), "flowquery-outside-"));
        fs.writeFileSync(path.join(root, "in.json"), JSON.stringify({ ok: true }));
        fs.writeFileSync(path.join(outside, "secret.json"), JSON.stringify({ ok: false }));
        try {
            setLoadPolicy({ fileRoot: root });
            const inside = new Runner('load json from "file://in.json" as d return d.ok as ok');
            await inside.run();
            expect(inside.results).toEqual([{ ok: true }]);

            const traversal = `file://../${path.basename(outside)}/secret.json`;
            const escape = new Runner(`load json from "${traversal}" as d return d`);
            await expect(escape.run()).rejects.toThrow("outside the allowed file root");

            const absolute = "file://" + path.join(outside, "secret.json").replace(/\\/g, "/");
            const escapeAbs = new Runner(`load json from "${absolute}" as d return d`);
            await expect(escapeAbs.run()).rejects.toThrow("outside the allowed file root");
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
            fs.rmSync(outside, { recursive: true, force: true });
        }
    });

    test("validateUrl is applied to redirect hops", async () => {
        const listen = async (handler: (req: any, res: any) => void) => {
            const s = http.createServer(handler);
            await new Promise<void>((resolve) => s.listen(0, "127.0.0.1", resolve));
            return s;
        };
        const json = (res: any, body: unknown) => {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify(body));
        };
        // A different port is a different origin.
        const echo = await listen((req, res) =>
            json(res, { auth: req.headers.authorization ?? null })
        );
        const echoPort = echo.address().port;
        const server = await listen((req, res) => {
            if (req.url === "/redirect") {
                res.writeHead(302, { Location: "http://localhost:1/blocked" });
                res.end();
            } else if (req.url === "/cross-origin") {
                res.writeHead(302, { Location: `http://127.0.0.1:${echoPort}/echo` });
                res.end();
            } else {
                json(res, { ok: true });
            }
        });
        const port = server.address().port;
        try {
            setLoadPolicy({ validateUrl: (url) => url.hostname === "127.0.0.1" });
            const allowed = new Runner(
                `load json from "http://127.0.0.1:${port}/data" as d return d.ok as ok`
            );
            await allowed.run();
            expect(allowed.results).toEqual([{ ok: true }]);

            const redirected = new Runner(
                `load json from "http://127.0.0.1:${port}/redirect" as d return d`
            );
            await expect(redirected.run()).rejects.toThrow(
                "URL http://localhost:1/blocked is not allowed by the load policy"
            );

            const crossOrigin = new Runner(
                `load json from "http://127.0.0.1:${port}/cross-origin" headers { Authorization: 'Bearer secret' } as d return d.auth as auth`
            );
            await crossOrigin.run();
            expect(crossOrigin.results).toEqual([{ auth: null }]);
        } finally {
            await new Promise((resolve) => server.close(resolve));
            await new Promise((resolve) => echo.close(resolve));
        }
    });
});

// ============================================================
// Subquery expression tests (EXISTS, COUNT, COLLECT)
// ============================================================

test("Test EXISTS subquery with matching pattern", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'},
                {id: 3, name: 'Charlie'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();

    const runner = new Runner(`
        MATCH (p:Person)
        WHERE EXISTS {
            MATCH (p)-[:KNOWS]->(:Person)
        }
        RETURN p.name AS name
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ name: "Alice" });
    expect(results[1]).toEqual({ name: "Bob" });
});

test("Test NOT EXISTS subquery", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'},
                {id: 3, name: 'Charlie'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();

    const runner = new Runner(`
        MATCH (p:Person)
        WHERE NOT EXISTS {
            MATCH (p)-[:KNOWS]->(:Person)
        }
        RETURN p.name AS name
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ name: "Charlie" });
});

test("Test EXISTS subquery with inner WHERE", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Alice', age: 30},
                {id: 2, name: 'Bob', age: 25},
                {id: 3, name: 'Charlie', age: 35}
            ] as record
            RETURN record.id as id, record.name as name, record.age as age
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 1, right_id: 3},
                {left_id: 2, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();

    const runner = new Runner(`
        MATCH (p:Person)
        WHERE EXISTS {
            MATCH (p)-[:KNOWS]->(friend:Person)
            WHERE friend.age > 30
        }
        RETURN p.name AS name
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ name: "Alice" });
    expect(results[1]).toEqual({ name: "Bob" });
});

test("Test EXISTS subquery combined with AND", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Alice', age: 30},
                {id: 2, name: 'Bob', age: 25},
                {id: 3, name: 'Charlie', age: 35}
            ] as record
            RETURN record.id as id, record.name as name, record.age as age
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();

    const runner = new Runner(`
        MATCH (p:Person)
        WHERE p.age >= 30 AND EXISTS {
            MATCH (p)-[:KNOWS]->(:Person)
        }
        RETURN p.name AS name
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ name: "Alice" });
});

test("Test EXISTS subquery without graph (pure data)", async () => {
    const runner = new Runner(`
        UNWIND [1, 2, 3, 4, 5] AS n
        WITH n
        WHERE EXISTS {
            UNWIND range(1, n) AS x
            WITH x WHERE x > 3
            RETURN x
        }
        RETURN n
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ n: 4 });
    expect(results[1]).toEqual({ n: 5 });
});

test("Test COUNT subquery basic", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'},
                {id: 3, name: 'Charlie'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 1, right_id: 3},
                {left_id: 2, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();

    const runner = new Runner(`
        MATCH (p:Person)
        WHERE COUNT {
            MATCH (p)-[:KNOWS]->(:Person)
        } > 1
        RETURN p.name AS name
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ name: "Alice" });
});

test("Test COUNT subquery in RETURN", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'},
                {id: 3, name: 'Charlie'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 1, right_id: 3},
                {left_id: 2, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();

    const runner = new Runner(`
        MATCH (p:Person)
        RETURN p.name AS name, COUNT {
            MATCH (p)-[:KNOWS]->(:Person)
        } AS friendCount
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ name: "Alice", friendCount: 2 });
    expect(results[1]).toEqual({ name: "Bob", friendCount: 1 });
    expect(results[2]).toEqual({ name: "Charlie", friendCount: 0 });
});

test("Test COUNT subquery returns 0 for empty result", async () => {
    const runner = new Runner(`
        RETURN COUNT {
            UNWIND [] AS x
            RETURN x
        } AS cnt
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ cnt: 0 });
});

test("Test COLLECT subquery basic", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'},
                {id: 3, name: 'Charlie'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 1, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();

    const runner = new Runner(`
        MATCH (p:Person)
        WHERE p.name = 'Alice'
        RETURN COLLECT {
            MATCH (p)-[:KNOWS]->(friend:Person)
            RETURN friend.name
        } AS friends
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0].friends).toEqual(["Bob", "Charlie"]);
});

test("Test COLLECT subquery with IN operator", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'},
                {id: 3, name: 'Charlie'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 1, right_id: 3},
                {left_id: 2, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();

    const runner = new Runner(`
        MATCH (p:Person)
        WHERE 'Charlie' IN COLLECT {
            MATCH (p)-[:KNOWS]->(friend:Person)
            RETURN friend.name
        }
        RETURN p.name AS name
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ name: "Alice" });
    expect(results[1]).toEqual({ name: "Bob" });
});

test("Test COLLECT subquery returns empty list for no results", async () => {
    const runner = new Runner(`
        RETURN COLLECT {
            UNWIND [] AS x
            RETURN x
        } AS items
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0]).toEqual({ items: [] });
});

test("Test EXISTS as return expression", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'},
                {id: 3, name: 'Charlie'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();

    const runner = new Runner(`
        MATCH (p:Person)
        RETURN p.name AS name, EXISTS {
            MATCH (p)-[:KNOWS]->(:Person)
        } AS hasFriends
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ name: "Alice", hasFriends: true });
    expect(results[1]).toEqual({ name: "Bob", hasFriends: false });
    expect(results[2]).toEqual({ name: "Charlie", hasFriends: false });
});

test("Test COUNT subquery with bare pattern (no MATCH)", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'},
                {id: 3, name: 'Charlie'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 1, right_id: 3},
                {left_id: 2, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();

    const runner = new Runner(`
        MATCH (p:Person)
        RETURN p.name AS name, COUNT { (p)-[:KNOWS]->(:Person) } AS friendCount
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ name: "Alice", friendCount: 2 });
    expect(results[1]).toEqual({ name: "Bob", friendCount: 1 });
    expect(results[2]).toEqual({ name: "Charlie", friendCount: 0 });
});

test("Test EXISTS subquery with bare pattern (no MATCH)", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'},
                {id: 3, name: 'Charlie'}
            ] as record
            RETURN record.id as id, record.name as name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();

    const runner = new Runner(`
        MATCH (p:Person)
        WHERE EXISTS { (p)-[:KNOWS]->(:Person) }
        RETURN p.name AS name
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({ name: "Alice" });
    expect(results[1]).toEqual({ name: "Bob" });
});

test("Test COUNT bare pattern with inner WHERE", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Person) AS {
            unwind [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'},
                {id: 3, name: 'Charlie'}
            ] as record
            RETURN record.id as id, record.name as name, record.id as age
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Person)-[:KNOWS]-(:Person) AS {
            unwind [
                {left_id: 1, right_id: 2},
                {left_id: 1, right_id: 3},
                {left_id: 2, right_id: 3}
            ] as record
            RETURN record.left_id as left_id, record.right_id as right_id
        }
    `).run();

    const runner = new Runner(`
        MATCH (p:Person)
        RETURN p.name AS name,
               COUNT { (p)-[:KNOWS]->(friend:Person) WHERE friend.id > 2 } AS cnt
    `);
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(3);
    expect(results[0]).toEqual({ name: "Alice", cnt: 1 });
    expect(results[1]).toEqual({ name: "Bob", cnt: 1 });
    expect(results[2]).toEqual({ name: "Charlie", cnt: 0 });
});

test("Test COLLECT rejects bare pattern (needs RETURN)", () => {
    expect(
        () =>
            new Runner(`
        MATCH (p:Person)
        RETURN COLLECT { (p)-[:KNOWS]->(:Person) } AS friends
    `)
    ).toThrow("COLLECT subquery must contain a RETURN clause");
});

test("Test unlabeled node match returns all nodes", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Fruit) AS {
            UNWIND [
                {id: 1, name: 'Apple'},
                {id: 2, name: 'Banana'}
            ] AS record
            RETURN record.id AS id, record.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Color) AS {
            UNWIND [
                {id: 3, name: 'Red'},
                {id: 4, name: 'Blue'}
            ] AS record
            RETURN record.id AS id, record.name AS name
        }
    `).run();
    const runner = new Runner("MATCH (n) RETURN n ORDER BY n.id");
    await runner.run();
    const results = runner.results;
    // Should return all nodes from both Fruit and Color
    expect(results.length).toBeGreaterThanOrEqual(4);
    const names = results.map((r: any) => r.n.name);
    expect(names).toContain("Apple");
    expect(names).toContain("Banana");
    expect(names).toContain("Red");
    expect(names).toContain("Blue");
});

test("Test unlabeled node match with property filter", async () => {
    const runner = new Runner("MATCH (n {name: 'Apple'}) RETURN n.name AS name");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(1);
    expect(results[0].name).toBe("Apple");
});

test("Test match with ORed node labels", async () => {
    await new Runner(`
        CREATE VIRTUAL (:Cat) AS {
            UNWIND [
                {id: 1, name: 'Whiskers'},
                {id: 2, name: 'Mittens'}
            ] AS record
            RETURN record.id AS id, record.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Dog) AS {
            UNWIND [
                {id: 3, name: 'Rex'},
                {id: 4, name: 'Buddy'}
            ] AS record
            RETURN record.id AS id, record.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:Fish) AS {
            UNWIND [
                {id: 5, name: 'Nemo'}
            ] AS record
            RETURN record.id AS id, record.name AS name
        }
    `).run();
    const runner = new Runner("MATCH (n:Cat|Dog) RETURN n ORDER BY n.id");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(4);
    const names = results.map((r: any) => r.n.name);
    expect(names).toContain("Whiskers");
    expect(names).toContain("Mittens");
    expect(names).toContain("Rex");
    expect(names).toContain("Buddy");
    expect(names).not.toContain("Nemo");
});

test("Test match with ORed node labels returns correct label", async () => {
    const runner = new Runner(
        "MATCH (n:Cat|Dog) RETURN n.name AS name, labels(n) AS lbls ORDER BY n.id"
    );
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(4);
    expect(results[0]).toEqual({ name: "Whiskers", lbls: ["Cat"] });
    expect(results[2]).toEqual({ name: "Rex", lbls: ["Dog"] });
});

test("Test match with ORed node labels with optional colon syntax", async () => {
    const runner = new Runner("MATCH (n:Cat|:Dog) RETURN n ORDER BY n.id");
    await runner.run();
    const results = runner.results;
    expect(results.length).toBe(4);
});

test("Test same relationship type between different node labels", async () => {
    await new Runner(`
        CREATE VIRTUAL (:SRPerson) AS {
            UNWIND [{id: 1, name: 'Alice'}, {id: 2, name: 'Bob'}] AS r
            RETURN r.id AS id, r.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:SRMovie) AS {
            UNWIND [{id: 1, title: 'Inception'}, {id: 2, title: 'Matrix'}] AS r
            RETURN r.id AS id, r.title AS title
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:SRFood) AS {
            UNWIND [{id: 1, name: 'Pizza'}, {id: 2, name: 'Sushi'}] AS r
            RETURN r.id AS id, r.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:SRPerson)-[:SR_LIKES]-(:SRMovie) AS {
            UNWIND [{left_id: 1, right_id: 1}, {left_id: 2, right_id: 2}] AS r
            RETURN r.left_id AS left_id, r.right_id AS right_id
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:SRPerson)-[:SR_LIKES]-(:SRFood) AS {
            UNWIND [{left_id: 1, right_id: 2}, {left_id: 2, right_id: 1}] AS r
            RETURN r.left_id AS left_id, r.right_id AS right_id
        }
    `).run();

    // Query movies liked by persons
    const movieRunner = new Runner(`
        MATCH (p:SRPerson)-[:SR_LIKES]->(m:SRMovie)
        RETURN p.name AS person, m.title AS movie ORDER BY p.name
    `);
    await movieRunner.run();
    expect(movieRunner.results.length).toBe(2);
    expect(movieRunner.results[0]).toEqual({ person: "Alice", movie: "Inception" });
    expect(movieRunner.results[1]).toEqual({ person: "Bob", movie: "Matrix" });

    // Query food liked by persons
    const foodRunner = new Runner(`
        MATCH (p:SRPerson)-[:SR_LIKES]->(f:SRFood)
        RETURN p.name AS person, f.name AS food ORDER BY p.name
    `);
    await foodRunner.run();
    expect(foodRunner.results.length).toBe(2);
    expect(foodRunner.results[0]).toEqual({ person: "Alice", food: "Sushi" });
    expect(foodRunner.results[1]).toEqual({ person: "Bob", food: "Pizza" });
});

test("Test same relationship type matches both label pairs independently", async () => {
    // Verify both relationship definitions coexist by querying each separately
    const movieRunner = new Runner(`
        MATCH (p:SRPerson)-[:SR_LIKES]->(m:SRMovie) RETURN count(p) AS cnt
    `);
    await movieRunner.run();
    expect(movieRunner.results[0].cnt).toBe(2);

    const foodRunner = new Runner(`
        MATCH (p:SRPerson)-[:SR_LIKES]->(f:SRFood) RETURN count(p) AS cnt
    `);
    await foodRunner.run();
    expect(foodRunner.results[0].cnt).toBe(2);
});

test("Test delete virtual with same relationship type only removes specific label pair", async () => {
    await new Runner(`
        DELETE VIRTUAL (:SRPerson)-[:SR_LIKES]-(:SRFood)
    `).run();

    // Movie relationship should still work
    const movieRunner = new Runner(`
        MATCH (p:SRPerson)-[:SR_LIKES]->(m:SRMovie)
        RETURN p.name AS person, m.title AS movie ORDER BY p.name
    `);
    await movieRunner.run();
    expect(movieRunner.results.length).toBe(2);
    expect(movieRunner.results[0]).toEqual({ person: "Alice", movie: "Inception" });

    // Food relationship should no longer exist
    const foodRunner = new Runner(`
        MATCH (p:SRPerson)-[:SR_LIKES]->(f:SRFood)
        RETURN p.name AS person, f.name AS food
    `);
    await expect(foodRunner.run()).rejects.toThrow();

    // Cleanup
    await new Runner("DELETE VIRTUAL (:SRPerson)-[:SR_LIKES]-(:SRMovie)").run();
    await new Runner("DELETE VIRTUAL (:SRPerson)").run();
    await new Runner("DELETE VIRTUAL (:SRMovie)").run();
    await new Runner("DELETE VIRTUAL (:SRFood)").run();
});

test("Test schema with same relationship type between different node labels", async () => {
    await new Runner(`
        CREATE VIRTUAL (:SchPerson) AS {
            UNWIND [{id: 1, name: 'Alice'}] AS r RETURN r.id AS id, r.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:SchMovie) AS { UNWIND [{id: 1, title: 'X'}] AS r RETURN r.id AS id, r.title AS title }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:SchFood) AS { UNWIND [{id: 1, item: 'Y'}] AS r RETURN r.id AS id, r.item AS item }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:SchPerson)-[:SCH_LIKES]-(:SchMovie) AS {
            UNWIND [{left_id: 1, right_id: 1}] AS r RETURN r.left_id AS left_id, r.right_id AS right_id
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:SchPerson)-[:SCH_LIKES]-(:SchFood) AS {
            UNWIND [{left_id: 1, right_id: 1}] AS r RETURN r.left_id AS left_id, r.right_id AS right_id
        }
    `).run();

    const schemaRunner = new Runner(`
        CALL schema() YIELD kind, label, type, from_label, to_label
        WITH kind, label, type, from_label, to_label
        WHERE type = 'SCH_LIKES'
        RETURN kind, type, from_label, to_label ORDER BY to_label
    `);
    await schemaRunner.run();
    expect(schemaRunner.results.length).toBe(2);
    expect(schemaRunner.results[0]).toEqual({
        kind: "Relationship",
        type: "SCH_LIKES",
        from_label: "SchPerson",
        to_label: "SchFood",
    });
    expect(schemaRunner.results[1]).toEqual({
        kind: "Relationship",
        type: "SCH_LIKES",
        from_label: "SchPerson",
        to_label: "SchMovie",
    });

    // Cleanup
    await new Runner("DELETE VIRTUAL (:SchPerson)-[:SCH_LIKES]-(:SchMovie)").run();
    await new Runner("DELETE VIRTUAL (:SchPerson)-[:SCH_LIKES]-(:SchFood)").run();
    await new Runner("DELETE VIRTUAL (:SchPerson)").run();
    await new Runner("DELETE VIRTUAL (:SchMovie)").run();
    await new Runner("DELETE VIRTUAL (:SchFood)").run();
});

test("Reserved keyword 'end' works end-to-end as a node variable name", async () => {
    // Bug repro: prior to the parser fix, MATCH (end:KwUser) threw
    // "Expected closing parenthesis for node definition".
    await new Runner(`
        CREATE VIRTUAL (:KwUser) AS {
            UNWIND [
                {id: 1, name: 'Alice'},
                {id: 2, name: 'Bob'}
            ] AS record
            RETURN record.id AS id, record.name AS name
        }
    `).run();
    const match = new Runner(`
        MATCH (end:KwUser)
        WHERE end.name = 'Alice'
        RETURN end.name AS name
    `);
    await match.run();
    expect(match.results.length).toBe(1);
    expect(match.results[0]).toEqual({ name: "Alice" });

    // Cleanup
    await new Runner("DELETE VIRTUAL (:KwUser)").run();
});

test("Variable-length path with property filter on end node still yields intermediate nodes", async () => {
    // Bug repro: when a *m..n pattern had a property filter on the end node
    // (e.g. (t:User {displayName: 'D'}) or WHERE t.x = 'y'), the intermediate
    // matches' endNode was never populated, so nodes(p) collapsed to
    // [startNode, endNode] regardless of how many hops were traversed.
    await new Runner(`
        CREATE VIRTUAL (:VlpPerson) AS {
            UNWIND [
                {id: 1, name: 'P1'},
                {id: 2, name: 'P2'},
                {id: 3, name: 'P3'},
                {id: 4, name: 'P4'}
            ] AS record
            RETURN record.id AS id, record.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:VlpPerson)-[:VLP_KNOWS]-(:VlpPerson) AS {
            UNWIND [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3},
                {left_id: 3, right_id: 4}
            ] AS record
            RETURN record.left_id AS left_id, record.right_id AS right_id
        }
    `).run();

    // Inline property filter on end node — 3-hop path must include all 4 nodes.
    const inlineMatch = new Runner(`
        MATCH p=(s:VlpPerson {name: 'P1'})-[:VLP_KNOWS*1..3]->(t:VlpPerson {name: 'P4'})
        RETURN nodes(p) AS ns
    `);
    await inlineMatch.run();
    expect(inlineMatch.results.length).toBe(1);
    const inlineNames = inlineMatch.results[0].ns.map((n: any) => n.name);
    expect(inlineNames).toEqual(["P1", "P2", "P3", "P4"]);

    // Equivalent WHERE filter — same expectation.
    const whereMatch = new Runner(`
        MATCH p=(s:VlpPerson)-[:VLP_KNOWS*1..3]->(t:VlpPerson)
        WHERE s.name = 'P1' AND t.name = 'P4'
        RETURN nodes(p) AS ns
    `);
    await whereMatch.run();
    expect(whereMatch.results.length).toBe(1);
    const whereNames = whereMatch.results[0].ns.map((n: any) => n.name);
    expect(whereNames).toEqual(["P1", "P2", "P3", "P4"]);

    // Cleanup
    await new Runner("DELETE VIRTUAL (:VlpPerson)-[:VLP_KNOWS]-(:VlpPerson)").run();
    await new Runner("DELETE VIRTUAL (:VlpPerson)").run();
});

test("length() returns number of relationships in a path", async () => {
    await new Runner(`
        CREATE VIRTUAL (:LenPerson) AS {
            UNWIND [
                {id: 1, name: 'P1'},
                {id: 2, name: 'P2'},
                {id: 3, name: 'P3'},
                {id: 4, name: 'P4'}
            ] AS record
            RETURN record.id AS id, record.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:LenPerson)-[:LEN_KNOWS]-(:LenPerson) AS {
            UNWIND [
                {left_id: 1, right_id: 2},
                {left_id: 2, right_id: 3},
                {left_id: 3, right_id: 4}
            ] AS record
            RETURN record.left_id AS left_id, record.right_id AS right_id
        }
    `).run();

    // Single-hop path -> length 1.
    const single = new Runner(`
        MATCH p=(:LenPerson {name: 'P1'})-[:LEN_KNOWS]->(:LenPerson {name: 'P2'})
        RETURN length(p) AS len
    `);
    await single.run();
    expect(single.results.length).toBe(1);
    expect(single.results[0]).toEqual({ len: 1 });

    // 3-hop variable-length path -> length 3.
    const multi = new Runner(`
        MATCH p=(:LenPerson {name: 'P1'})-[:LEN_KNOWS*1..3]->(:LenPerson {name: 'P4'})
        RETURN length(p) AS len
    `);
    await multi.run();
    expect(multi.results.length).toBe(1);
    expect(multi.results[0]).toEqual({ len: 3 });

    // length(null) -> 0.
    const nullCase = new Runner("RETURN length(null) AS len");
    await nullCase.run();
    expect(nullCase.results.length).toBe(1);
    expect(nullCase.results[0]).toEqual({ len: 0 });

    // length() rejects non-array input.
    await expect(new Runner("RETURN length(42) AS len").run()).rejects.toThrow(
        "length() expects a path"
    );

    // Cleanup
    await new Runner("DELETE VIRTUAL (:LenPerson)-[:LEN_KNOWS]-(:LenPerson)").run();
    await new Runner("DELETE VIRTUAL (:LenPerson)").run();
});

// ============================================================
// Extended metadata: labels, types, sources, properties
// ============================================================

test("Test metadata for simple return has empty info fields", () => {
    const runner = new Runner("RETURN 1 AS x");
    const meta = runner.metadata;
    const info = meta.info!;
    expect(info).toBeDefined();
    expect(info.node_labels).toEqual([]);
    expect(info.relationship_types).toEqual([]);
    expect(info.sources).toEqual([]);
    expect(info.node_properties).toEqual({});
    expect(info.relationship_properties).toEqual({});
});

test("Test metadata captures node labels and properties from MATCH", async () => {
    await new Runner(`
        CREATE VIRTUAL (:MetaLabelPerson) AS {
            UNWIND [{id: 1, name: 'Alice', age: 30}] AS r
            RETURN r.id AS id, r.name AS name, r.age AS age
        }
    `).run();

    const runner = new Runner(`
        MATCH (p:MetaLabelPerson {name: 'Alice'})
        WHERE p.age > 18
        RETURN p.name AS name
    `);
    const info = runner.metadata.info!;
    expect(info.node_labels).toEqual(["MetaLabelPerson"]);
    expect(info.relationship_types).toEqual([]);
    expect(info.node_properties).toEqual({
        MetaLabelPerson: ["age", "name"],
    });
    expect(info.relationship_properties).toEqual({});

    await new Runner("DELETE VIRTUAL (:MetaLabelPerson)").run();
});

test("Test metadata captures relationship types and properties", async () => {
    await new Runner(`
        CREATE VIRTUAL (:MetaCity) AS {
            UNWIND [{id: 1, name: 'NYC'}, {id: 2, name: 'LA'}] AS r
            RETURN r.id AS id, r.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:MetaCity)-[:META_FLIGHT]-(:MetaCity) AS {
            UNWIND [{left_id: 1, right_id: 2, airline: 'X'}] AS r
            RETURN r.left_id AS left_id, r.right_id AS right_id, r.airline AS airline
        }
    `).run();

    const runner = new Runner(`
        MATCH (a:MetaCity)-[r:META_FLIGHT]->(b:MetaCity)
        RETURN a.name AS from, b.name AS to, r.airline AS airline
    `);
    const info = runner.metadata.info!;
    expect(info.node_labels).toEqual(["MetaCity"]);
    expect(info.relationship_types).toEqual(["META_FLIGHT"]);
    expect(info.node_properties).toEqual({ MetaCity: ["name"] });
    expect(info.relationship_properties).toEqual({ META_FLIGHT: ["airline"] });

    await new Runner("DELETE VIRTUAL (:MetaCity)-[:META_FLIGHT]-(:MetaCity)").run();
    await new Runner("DELETE VIRTUAL (:MetaCity)").run();
});

test("Test metadata captures sources from CREATE VIRTUAL definitions", () => {
    const runner = new Runner(`
        CREATE VIRTUAL (:MetaSrcTodo) AS {
            LOAD JSON FROM "https://example.com/todos" AS todo
            RETURN todo.id AS id, todo.title AS title
        };
        CREATE VIRTUAL (:MetaSrcUser) AS {
            LOAD JSON FROM "https://example.com/users" AS user
            RETURN user.id AS id, user.name AS name
        }
    `);
    const info = runner.metadata.info!;
    expect(info.sources).toEqual(["https://example.com/todos", "https://example.com/users"]);
    expect(info.node_labels).toEqual(["MetaSrcTodo", "MetaSrcUser"]);
});

test("Test metadata captures sources from registered virtuals via MATCH", async () => {
    await new Runner(`
        CREATE VIRTUAL (:MetaRegisteredTodo) AS {
            LOAD JSON FROM "https://example.com/registered-todos" AS todo
            RETURN todo.id AS id, todo.title AS title
        }
    `).run();

    const runner = new Runner(`
        MATCH (t:MetaRegisteredTodo) RETURN t.title AS title
    `);
    const info = runner.metadata.info!;
    expect(info.node_labels).toEqual(["MetaRegisteredTodo"]);
    expect(info.sources).toEqual(["https://example.com/registered-todos"]);
    expect(info.node_properties).toEqual({ MetaRegisteredTodo: ["title"] });

    await new Runner("DELETE VIRTUAL (:MetaRegisteredTodo)").run();
});

test("Test metadata sources from registered virtual relationships via MATCH", async () => {
    await new Runner(`
        CREATE VIRTUAL (:MetaRegCity) AS {
            LOAD JSON FROM "https://example.com/cities" AS city
            RETURN city.id AS id, city.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:MetaRegCity)-[:META_REG_ROUTE]-(:MetaRegCity) AS {
            LOAD JSON FROM "https://example.com/routes" AS route
            RETURN route.left_id AS left_id, route.right_id AS right_id
        }
    `).run();

    const runner = new Runner(`
        MATCH (a:MetaRegCity)-[:META_REG_ROUTE]->(b:MetaRegCity)
        RETURN a.name AS from, b.name AS to
    `);
    const info = runner.metadata.info!;
    expect(info.node_labels).toEqual(["MetaRegCity"]);
    expect(info.relationship_types).toEqual(["META_REG_ROUTE"]);
    expect(info.sources).toEqual(["https://example.com/cities", "https://example.com/routes"]);

    await new Runner("DELETE VIRTUAL (:MetaRegCity)-[:META_REG_ROUTE]-(:MetaRegCity)").run();
    await new Runner("DELETE VIRTUAL (:MetaRegCity)").run();
});

test("Test metadata captures DELETE VIRTUAL labels and types", () => {
    const runner = new Runner(`
        DELETE VIRTUAL (:MetaDelLabel);
        DELETE VIRTUAL (:MetaDelLeft)-[:META_DEL_TYPE]-(:MetaDelRight)
    `);
    const meta = runner.metadata;
    expect(meta.virtual_nodes_deleted).toBe(1);
    expect(meta.virtual_relationships_deleted).toBe(1);
    const info = meta.info!;
    expect(info.node_labels.sort()).toEqual(["MetaDelLabel", "MetaDelLeft", "MetaDelRight"]);
    expect(info.relationship_types).toEqual(["META_DEL_TYPE"]);
});

test("Test metadata captures ORed labels and relationship types", async () => {
    await new Runner(`
        CREATE VIRTUAL (:MetaOrCat) AS {
            UNWIND [{id: 1, name: 'Tom'}] AS r RETURN r.id AS id, r.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:MetaOrDog) AS {
            UNWIND [{id: 2, name: 'Rex'}] AS r RETURN r.id AS id, r.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:MetaOrCat)-[:META_OR_CHASES]-(:MetaOrDog) AS {
            UNWIND [] AS r RETURN r.left_id AS left_id, r.right_id AS right_id
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:MetaOrCat)-[:META_OR_PLAYS]-(:MetaOrDog) AS {
            UNWIND [] AS r RETURN r.left_id AS left_id, r.right_id AS right_id
        }
    `).run();

    const runner = new Runner(`
        MATCH (a:MetaOrCat|MetaOrDog)-[r:META_OR_CHASES|META_OR_PLAYS]->(b:MetaOrCat|MetaOrDog)
        RETURN a.name AS x
    `);
    const info = runner.metadata.info!;
    expect(info.node_labels).toEqual(["MetaOrCat", "MetaOrDog"]);
    expect(info.relationship_types).toEqual(["META_OR_CHASES", "META_OR_PLAYS"]);
    // Property `name` is accessed on `a` whose labels are MetaOrCat|MetaOrDog;
    // it should be recorded under both labels.
    expect(info.node_properties).toEqual({
        MetaOrCat: ["name"],
        MetaOrDog: ["name"],
    });

    await new Runner("DELETE VIRTUAL (:MetaOrCat)-[:META_OR_CHASES]-(:MetaOrDog)").run();
    await new Runner("DELETE VIRTUAL (:MetaOrCat)-[:META_OR_PLAYS]-(:MetaOrDog)").run();
    await new Runner("DELETE VIRTUAL (:MetaOrCat)").run();
    await new Runner("DELETE VIRTUAL (:MetaOrDog)").run();
});

test("Test metadata does not include properties from inside CREATE VIRTUAL definition", () => {
    // The properties in `RETURN r.id AS id, r.name AS name` belong to the
    // virtual definition, not the outer query, and must not surface in
    // node_properties.
    const runner = new Runner(`
        CREATE VIRTUAL (:MetaInnerOnly) AS {
            UNWIND [{id: 1, name: 'A'}] AS r
            RETURN r.id AS id, r.name AS name
        }
    `);
    const info = runner.metadata.info!;
    expect(info.node_labels).toEqual(["MetaInnerOnly"]);
    expect(info.node_properties).toEqual({});
});

test("Test metadata info is a copy", () => {
    const runner = new Runner(`
        CREATE VIRTUAL (:MetaCopyNode) AS { RETURN 1 AS id }
    `);
    const meta1 = runner.metadata;
    const info1 = meta1.info!;
    info1.node_labels.push("Mutated");
    info1.sources.push("http://mutated");
    info1.node_properties["Mutated"] = ["x"];
    info1.nodes["Mutated"] = { properties: ["x"], sources: ["http://mutated"] };
    const info2 = runner.metadata.info!;
    expect(info2.node_labels).toEqual(["MetaCopyNode"]);
    expect(info2.sources).toEqual([]);
    expect(info2.node_properties).toEqual({});
    expect(Object.keys(info2.nodes)).toEqual(["MetaCopyNode"]);
});

test("Test metadata lineage links node label to properties and sources", async () => {
    await new Runner(`
        CREATE VIRTUAL (:MetaLinPerson) AS {
            LOAD JSON FROM "https://example.com/persons" AS p
            RETURN p.id AS id, p.name AS name, p.age AS age
        }
    `).run();

    const runner = new Runner(`
        MATCH (p:MetaLinPerson)
        WHERE p.age > 18
        RETURN p.name AS name
    `);
    const info = runner.metadata.info!;
    expect(info.nodes).toEqual({
        MetaLinPerson: {
            properties: ["age", "name"],
            sources: ["https://example.com/persons"],
            literal_values: {},
        },
    });
    expect(info.relationships).toEqual({});
    // Flat fields stay consistent with the per-entity lineage.
    expect(info.sources).toEqual(["https://example.com/persons"]);
    expect(info.node_properties).toEqual({ MetaLinPerson: ["age", "name"] });

    await new Runner("DELETE VIRTUAL (:MetaLinPerson)").run();
});

test("Test metadata lineage links relationship type to properties and sources", async () => {
    await new Runner(`
        CREATE VIRTUAL (:MetaLinCity) AS {
            LOAD JSON FROM "https://example.com/cities" AS c
            RETURN c.id AS id, c.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:MetaLinCity)-[:META_LIN_FLIGHT]-(:MetaLinCity) AS {
            LOAD JSON FROM "https://example.com/flights" AS f
            RETURN f.left_id AS left_id, f.right_id AS right_id, f.airline AS airline
        }
    `).run();

    const runner = new Runner(`
        MATCH (a:MetaLinCity)-[r:META_LIN_FLIGHT]->(b:MetaLinCity)
        RETURN a.name AS origin, b.name AS destination, r.airline AS airline
    `);
    const info = runner.metadata.info!;
    expect(info.nodes).toEqual({
        MetaLinCity: {
            properties: ["name"],
            sources: ["https://example.com/cities"],
            literal_values: {},
        },
    });
    expect(info.relationships).toEqual({
        META_LIN_FLIGHT: {
            properties: ["airline"],
            sources: ["https://example.com/flights"],
            literal_values: {},
        },
    });
    expect(info.sources).toEqual(["https://example.com/cities", "https://example.com/flights"]);

    await new Runner("DELETE VIRTUAL (:MetaLinCity)-[:META_LIN_FLIGHT]-(:MetaLinCity)").run();
    await new Runner("DELETE VIRTUAL (:MetaLinCity)").run();
});

test("Test metadata lineage aggregates multiple sources for one relationship type", async () => {
    // Same SR_LIKES type backed by two physical relationships with different
    // endpoint labels and different source URLs. The lineage entry for the
    // type should list both sources.
    await new Runner(`
        CREATE VIRTUAL (:MetaLinPerson2) AS {
            UNWIND [{id: 1, name: 'Alice'}] AS r RETURN r.id AS id, r.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:MetaLinMovie) AS {
            UNWIND [{id: 1, title: 'X'}] AS r RETURN r.id AS id, r.title AS title
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:MetaLinFood) AS {
            UNWIND [{id: 1, name: 'Pizza'}] AS r RETURN r.id AS id, r.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:MetaLinPerson2)-[:META_LIN_LIKES]-(:MetaLinMovie) AS {
            LOAD JSON FROM "https://example.com/likes-movies" AS r
            RETURN r.left_id AS left_id, r.right_id AS right_id
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:MetaLinPerson2)-[:META_LIN_LIKES]-(:MetaLinFood) AS {
            LOAD JSON FROM "https://example.com/likes-food" AS r
            RETURN r.left_id AS left_id, r.right_id AS right_id
        }
    `).run();

    const runner = new Runner(`
        MATCH (p:MetaLinPerson2)-[:META_LIN_LIKES]->(x)
        RETURN p.name AS name
    `);
    const info = runner.metadata.info!;
    expect(info.relationships.META_LIN_LIKES.sources).toEqual([
        "https://example.com/likes-food",
        "https://example.com/likes-movies",
    ]);

    await new Runner("DELETE VIRTUAL (:MetaLinPerson2)-[:META_LIN_LIKES]-(:MetaLinMovie)").run();
    await new Runner("DELETE VIRTUAL (:MetaLinPerson2)-[:META_LIN_LIKES]-(:MetaLinFood)").run();
    await new Runner("DELETE VIRTUAL (:MetaLinPerson2)").run();
    await new Runner("DELETE VIRTUAL (:MetaLinMovie)").run();
    await new Runner("DELETE VIRTUAL (:MetaLinFood)").run();
});

test("Test metadata captures node properties from ORDER BY attached to RETURN", () => {
    // ORDER BY clauses attached to a RETURN are stored privately on the
    // Return operation, so the crawler must descend into them explicitly.
    const runner = new Runner(`
        MATCH (u:MetaOrderUser)
        RETURN u.name AS n
        ORDER BY u.age DESC
    `);
    const info = runner.metadata.info!;
    expect(info.node_properties).toEqual({ MetaOrderUser: ["age", "name"] });
});

test("Test metadata captures node properties from WHERE attached to RETURN", () => {
    // WHERE attached to a RETURN is also stored privately on the Return
    // operation rather than as an op.next sibling.
    const runner = new Runner(`
        MATCH (u:MetaWhereOnReturnUser)
        RETURN u.name AS n WHERE u.age > 18
    `);
    const info = runner.metadata.info!;
    expect(info.node_properties).toEqual({
        MetaWhereOnReturnUser: ["age", "name"],
    });
});

test("Test metadata captures node properties from WITH clauses", () => {
    const runner = new Runner(`
        MATCH (u:MetaWithUser)
        WITH u.team AS t, u.name AS n
        RETURN t AS team, n AS name
    `);
    const info = runner.metadata.info!;
    expect(info.node_properties).toEqual({ MetaWithUser: ["name", "team"] });
});

test("Test metadata captures literal values from inline node properties", () => {
    const runner = new Runner(`
        MATCH (u:MetaLitInlineUser {id: 'rick.o', tenant: 'engineering'})
        RETURN u.displayName
    `);
    const info = runner.metadata.info!;
    expect(info.nodes.MetaLitInlineUser.literal_values).toEqual({
        id: ["rick.o"],
        tenant: ["engineering"],
    });
});

test("Test metadata captures literal values from inline relationship properties", () => {
    const runner = new Runner(`
        MATCH (a:MetaLitRelLeft)-[:META_LIT_REL {issuingAuthority: 'ISC2'}]->(b:MetaLitRelRight)
        RETURN a, b
    `);
    const info = runner.metadata.info!;
    expect(info.relationships.META_LIT_REL.literal_values).toEqual({
        issuingAuthority: ["ISC2"],
    });
});

test("Test metadata captures literal values from WHERE equality predicates", () => {
    const runner = new Runner(`
        MATCH (u:MetaLitEqUser)
        WHERE u.displayName = 'Richard Davies' AND 'admin' = u.role
        RETURN u
    `);
    const info = runner.metadata.info!;
    expect(info.nodes.MetaLitEqUser.literal_values).toEqual({
        displayName: ["Richard Davies"],
        role: ["admin"],
    });
});

test("Test metadata captures literal values from WHERE IN predicates", () => {
    const runner = new Runner(`
        MATCH (u:MetaLitInUser)
        WHERE u.id IN ['rick.o', 'helena.i']
        RETURN u
    `);
    const info = runner.metadata.info!;
    expect(info.nodes.MetaLitInUser.literal_values).toEqual({
        id: ["rick.o", "helena.i"],
    });
});

test("Test metadata literal values combine inline and predicate sources without duplicates", () => {
    const runner = new Runner(`
        MATCH (u:MetaLitMergeUser {id: 'rick.o'})
        WHERE u.id = 'rick.o' OR u.id IN ['helena.i', 'rick.o']
        RETURN u.name
    `);
    const info = runner.metadata.info!;
    expect(info.nodes.MetaLitMergeUser.literal_values).toEqual({
        id: ["rick.o", "helena.i"],
    });
});

test("Test metadata skips non-literal expressions for literal values", () => {
    // Non-literal rhs (a Reference bound by an earlier UNWIND) must not
    // be captured into literal_values.
    const runner = new Runner(`
        UNWIND ['rick.o'] AS pickedId
        MATCH (u:MetaLitNonLitUser)
        WHERE u.id = pickedId
        RETURN u
    `);
    const info = runner.metadata.info!;
    // u.id appears in info.node_properties (consumed)…
    expect(info.node_properties).toEqual({ MetaLitNonLitUser: ["id"] });
    // …but its rhs is a Reference, not a literal, so no literal_values
    // entry is recorded.
    expect(info.nodes.MetaLitNonLitUser.literal_values).toEqual({});
});

test("Test metadata declared properties from inline CREATE VIRTUAL", () => {
    const runner = new Runner(`
        CREATE VIRTUAL (:MetaDeclInline) AS {
            UNWIND [{id: 'a', name: 'A', age: 30}] AS r
            RETURN r.id AS id, r.name AS displayName, r.age AS age
        }
    `);
    const info = runner.metadata.info!;
    expect(info.declared.nodes).toEqual({
        MetaDeclInline: {
            properties: ["age", "displayName", "id"],
            sources: [],
        },
    });
});

test("Test metadata declared properties from registered virtuals", async () => {
    await new Runner(`
        CREATE VIRTUAL (:MetaDeclReg) AS {
            LOAD JSON FROM "https://example.com/decl-reg" AS r
            RETURN r.id AS id, r.name AS displayName, r.role AS role
        }
    `).run();

    // A query that only references one declared property still surfaces
    // the *full* declared shape via info.declared.
    const runner = new Runner(`
        MATCH (n:MetaDeclReg)
        RETURN n.displayName AS dn
    `);
    const info = runner.metadata.info!;
    expect(info.nodes.MetaDeclReg.properties).toEqual(["displayName"]);
    expect(info.declared.nodes).toEqual({
        MetaDeclReg: {
            properties: ["displayName", "id", "role"],
            sources: ["https://example.com/decl-reg"],
        },
    });

    await new Runner("DELETE VIRTUAL (:MetaDeclReg)").run();
});

test("Test metadata declared properties for relationships", async () => {
    await new Runner(`
        CREATE VIRTUAL (:MetaDeclLeft) AS { UNWIND [{id: 1}] AS r RETURN r.id AS id }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:MetaDeclRight) AS { UNWIND [{id: 1}] AS r RETURN r.id AS id }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:MetaDeclLeft)-[:META_DECL_REL]-(:MetaDeclRight) AS {
            LOAD JSON FROM "https://example.com/decl-rel" AS r
            RETURN r.left_id AS left_id, r.right_id AS right_id, r.weight AS weight
        }
    `).run();

    const runner = new Runner(`
        MATCH (a:MetaDeclLeft)-[r:META_DECL_REL]->(b:MetaDeclRight)
        RETURN r.weight AS w
    `);
    const info = runner.metadata.info!;
    expect(info.declared.relationships).toEqual({
        META_DECL_REL: {
            properties: ["left_id", "right_id", "weight"],
            sources: ["https://example.com/decl-rel"],
        },
    });

    await new Runner("DELETE VIRTUAL (:MetaDeclLeft)-[:META_DECL_REL]-(:MetaDeclRight)").run();
    await new Runner("DELETE VIRTUAL (:MetaDeclLeft)").run();
    await new Runner("DELETE VIRTUAL (:MetaDeclRight)").run();
});

test("Test metadata declared map omits labels that have no declaration", () => {
    // A query that matches an unregistered label has no schema info to
    // surface, so it should not appear in info.declared.
    const runner = new Runner(`
        MATCH (u:MetaDeclMissing)
        RETURN u.name
    `);
    const info = runner.metadata.info!;
    expect(info.declared.nodes).toEqual({});
    expect(info.declared.relationships).toEqual({});
});

test("Test metadata clone preserves declared and literal_values", () => {
    const runner = new Runner(`
        CREATE VIRTUAL (:MetaCloneDecl) AS {
            UNWIND [{id: 'x', name: 'X'}] AS r
            RETURN r.id AS id, r.name AS displayName
        }
    `);
    const info1 = runner.metadata.info!;
    info1.declared.nodes["Mutated"] = { properties: ["m"], sources: [] };
    if (info1.nodes.MetaCloneDecl.literal_values) {
        info1.nodes.MetaCloneDecl.literal_values["mut"] = ["m"];
    }
    const info2 = runner.metadata.info!;
    expect(info2.declared.nodes.MetaCloneDecl).toEqual({
        properties: ["displayName", "id"],
        sources: [],
    });
    expect(info2.declared.nodes.Mutated).toBeUndefined();
    expect(info2.nodes.MetaCloneDecl.literal_values).toEqual({});
});

test("Test metadata preserves label binding through WITH-rebind", () => {
    // After `WITH u`, `u` is rebound to a passthrough Expression and a
    // subsequent `MATCH (u)` produces a NodeReference with empty labels.
    // Properties accessed on that re-bound `u` must still attribute to
    // the original `:MetaWithRebUser` label.
    const runner = new Runner(`
        MATCH (u:MetaWithRebUser)-[:META_WITH_REB_BASED_IN]->(o:MetaWithRebOffice)
        WHERE o.name CONTAINS 'Bergen'
        WITH u
        MATCH (u)<-[:META_WITH_REB_REPORTS_TO]-(report:MetaWithRebUser)
        RETURN u.displayName, u.jobTitle
    `);
    const info = runner.metadata.info!;
    expect(info.node_properties).toEqual({
        MetaWithRebUser: ["displayName", "jobTitle"],
        MetaWithRebOffice: ["name"],
    });
    expect(info.node_labels.sort()).toEqual(["MetaWithRebOffice", "MetaWithRebUser"]);
});

test("Test metadata WITH-rebind also recovers literal values via WHERE equality", () => {
    const runner = new Runner(`
        MATCH (u:MetaWithRebLitUser)
        WITH u
        MATCH (u)
        WHERE u.id = 'rick.o'
        RETURN u.displayName
    `);
    const info = runner.metadata.info!;
    expect(info.nodes.MetaWithRebLitUser.properties).toEqual(["displayName", "id"]);
    expect(info.nodes.MetaWithRebLitUser.literal_values).toEqual({
        id: ["rick.o"],
    });
});

// ===== STATIC virtual / REFRESH EVERY / DROP VIRTUAL / REFRESH VIRTUAL =====

const _cacheCounter = { count: 0 };
const _refreshCounter = { count: 0 };

@FunctionDef({
    description: "Counter generator for STATIC cache test",
    category: "async",
    parameters: [],
    output: { description: "Yields one record per call", type: "any" },
})
class StaticCacheCounterGen extends AsyncFunction {
    constructor() {
        super();
        this._expectedParameterCount = 0;
    }
    public async *generate(): AsyncGenerator<any> {
        _cacheCounter.count++;
        yield { id: _cacheCounter.count, name: "v" + _cacheCounter.count };
    }
}

@FunctionDef({
    description: "Counter generator for REFRESH VIRTUAL test",
    category: "async",
    parameters: [],
    output: { description: "Yields one record per call", type: "any" },
})
class RefreshCacheCounterGen extends AsyncFunction {
    constructor() {
        super();
        this._expectedParameterCount = 0;
    }
    public async *generate(): AsyncGenerator<any> {
        _refreshCounter.count++;
        yield { id: _refreshCounter.count };
    }
}

test("Test STATIC virtual node caches across queries", async () => {
    _cacheCounter.count = 0;
    await new Runner(
        `CREATE STATIC VIRTUAL (:CacheTestA) AS { CALL staticcachecountergen() YIELD id, name RETURN id, name }`
    ).run();
    const r1 = new Runner("MATCH (n:CacheTestA) RETURN n.id AS id");
    await r1.run();
    const r2 = new Runner("MATCH (n:CacheTestA) RETURN n.id AS id");
    await r2.run();
    expect(r1.results).toEqual(r2.results);
    expect(_cacheCounter.count).toBe(1);
    await new Runner("DROP VIRTUAL (:CacheTestA)").run();
});

test("Test STATIC re-CREATE without DROP throws", async () => {
    await new Runner(
        `CREATE STATIC VIRTUAL (:StaticDup) AS { UNWIND [{id:1}] AS r RETURN r.id AS id }`
    ).run();
    await expect(
        new Runner(
            `CREATE STATIC VIRTUAL (:StaticDup) AS { UNWIND [{id:2}] AS r RETURN r.id AS id }`
        ).run()
    ).rejects.toThrow(/already exists/);
    await new Runner("DROP VIRTUAL (:StaticDup)").run();
});

test("Test REFRESH EVERY without STATIC throws", () => {
    expect(
        () =>
            new Runner(
                `CREATE VIRTUAL (:NoStatic) AS { UNWIND [{id:1}] AS r RETURN r.id AS id } REFRESH EVERY 1 MINUTE`
            )
    ).toThrow(/REFRESH EVERY requires STATIC/);
});

test("Test REFRESH VIRTUAL invalidates cache", async () => {
    _refreshCounter.count = 0;
    await new Runner(
        `CREATE STATIC VIRTUAL (:RefreshTest) AS { CALL refreshcachecountergen() YIELD id RETURN id }`
    ).run();
    await new Runner("MATCH (n:RefreshTest) RETURN n.id AS id").run();
    await new Runner("MATCH (n:RefreshTest) RETURN n.id AS id").run();
    expect(_refreshCounter.count).toBe(1);
    await new Runner("REFRESH VIRTUAL (:RefreshTest)").run();
    await new Runner("MATCH (n:RefreshTest) RETURN n.id AS id").run();
    expect(_refreshCounter.count).toBe(2);
    await new Runner("DROP VIRTUAL (:RefreshTest)").run();
});

test("Test DROP VIRTUAL works as alias for DELETE VIRTUAL", async () => {
    const db = Database.getInstance();
    await new Runner(
        `CREATE VIRTUAL (:DropAlias) AS { UNWIND [{id:1}] AS r RETURN r.id AS id }`
    ).run();
    expect(db.getNode(new Node(null, "DropAlias"))).not.toBeNull();
    await new Runner("DROP VIRTUAL (:DropAlias)").run();
    expect(db.getNode(new Node(null, "DropAlias"))).toBeNull();
});

test("Test REFRESH EVERY parses all supported units to milliseconds", async () => {
    const db = Database.getInstance();
    const cases: { unit: string; amount: number; expected: number }[] = [
        { unit: "SECOND", amount: 1, expected: 1_000 },
        { unit: "SECONDS", amount: 30, expected: 30_000 },
        { unit: "MINUTE", amount: 1, expected: 60_000 },
        { unit: "MINUTES", amount: 5, expected: 300_000 },
        { unit: "HOUR", amount: 1, expected: 3_600_000 },
        { unit: "HOURS", amount: 2, expected: 7_200_000 },
        { unit: "DAY", amount: 1, expected: 86_400_000 },
        { unit: "DAYS", amount: 3, expected: 259_200_000 },
    ];
    for (const { unit, amount, expected } of cases) {
        const label = `RefreshUnit_${unit}_${amount}`;
        await new Runner(
            `CREATE STATIC VIRTUAL (:${label}) AS { UNWIND [{id:1}] AS r RETURN r.id AS id } REFRESH EVERY ${amount} ${unit}`
        ).run();
        const physical = db.getNode(new Node(null, label));
        expect(physical).not.toBeNull();
        expect(physical!.refreshEveryMs).toBe(expected);
        expect(physical!.isStatic).toBe(true);
        await new Runner(`DROP VIRTUAL (:${label})`).run();
    }
});

test("Test REFRESH EVERY re-executes sub-query after TTL elapses", async () => {
    _refreshCounter.count = 0;
    await new Runner(
        `CREATE STATIC VIRTUAL (:TtlRefresh) AS { CALL refreshcachecountergen() YIELD id RETURN id } REFRESH EVERY 1 SECOND`
    ).run();

    // Two back-to-back accesses hit the cache.
    await new Runner("MATCH (n:TtlRefresh) RETURN n.id AS id").run();
    await new Runner("MATCH (n:TtlRefresh) RETURN n.id AS id").run();
    expect(_refreshCounter.count).toBe(1);

    // Wait past the 1-second TTL.
    await new Promise<void>((resolve) => setTimeout(resolve, 1100));

    // Next access should re-execute the backing sub-query.
    await new Runner("MATCH (n:TtlRefresh) RETURN n.id AS id").run();
    expect(_refreshCounter.count).toBe(2);

    await new Runner("DROP VIRTUAL (:TtlRefresh)").run();
});

// ===== Refreshable LET / REFRESH BINDING / DROP BINDING =====

const _letCacheCounter = { count: 0 };
const _letRefreshCounter = { count: 0 };

@FunctionDef({
    description: "Counter generator for LET cache test",
    category: "async",
    parameters: [],
    output: { description: "Yields one record per call", type: "any" },
})
class StaticLetCounterGen extends AsyncFunction {
    constructor() {
        super();
        this._expectedParameterCount = 0;
    }
    public async *generate(): AsyncGenerator<any> {
        _letCacheCounter.count++;
        yield { id: _letCacheCounter.count };
    }
}

@FunctionDef({
    description: "Counter generator for REFRESH BINDING test",
    category: "async",
    parameters: [],
    output: { description: "Yields one record per call", type: "any" },
})
class RefreshLetCounterGen extends AsyncFunction {
    constructor() {
        super();
        this._expectedParameterCount = 0;
    }
    public async *generate(): AsyncGenerator<any> {
        _letRefreshCounter.count++;
        yield { id: _letRefreshCounter.count };
    }
}

test("Test plain LET sub-query caches the result", async () => {
    _letCacheCounter.count = 0;
    await new Runner(`LET letCacheA = { CALL staticletcountergen() YIELD id RETURN id }`).run();
    const r1 = new Runner("LOAD JSON FROM letCacheA AS x RETURN x.id AS id");
    await r1.run();
    const r2 = new Runner("LOAD JSON FROM letCacheA AS x RETURN x.id AS id");
    await r2.run();
    expect(r1.results).toEqual(r2.results);
    expect(_letCacheCounter.count).toBe(1);
    await new Runner("DROP BINDING letCacheA").run();
});

test("Test refreshable LET re-create without DROP throws", async () => {
    await new Runner(
        `LET letDup = { UNWIND [{id:1}] AS r RETURN r.id AS id } REFRESH EVERY 1 MINUTE`
    ).run();
    await expect(
        new Runner(
            `LET letDup = { UNWIND [{id:2}] AS r RETURN r.id AS id } REFRESH EVERY 1 MINUTE`
        ).run()
    ).rejects.toThrow(/already exists/);
    await new Runner("DROP BINDING letDup").run();
});

test("Test LET REFRESH EVERY with expression RHS throws", () => {
    expect(() => new Runner(`LET bad = 42 REFRESH EVERY 1 MINUTE`)).toThrow(
        /LET REFRESH EVERY requires a sub-query/
    );
});

test("Test REFRESH BINDING invalidates cache", async () => {
    _letRefreshCounter.count = 0;
    await new Runner(
        `LET letRefreshTest = { CALL refreshletcountergen() YIELD id RETURN id } REFRESH EVERY 1 MINUTE`
    ).run();
    await new Runner("LOAD JSON FROM letRefreshTest AS x RETURN x.id AS id").run();
    await new Runner("LOAD JSON FROM letRefreshTest AS x RETURN x.id AS id").run();
    expect(_letRefreshCounter.count).toBe(1);
    await new Runner("REFRESH BINDING letRefreshTest").run();
    await new Runner("LOAD JSON FROM letRefreshTest AS x RETURN x.id AS id").run();
    expect(_letRefreshCounter.count).toBe(2);
    await new Runner("DROP BINDING letRefreshTest").run();
});

test("Test DROP BINDING removes the binding", async () => {
    await new Runner(`LET dropMe = 7`).run();
    await new Runner("DROP BINDING dropMe").run();
    await expect(new Runner("LOAD JSON FROM dropMe AS x RETURN x").run()).rejects.toThrow(
        /is not defined/
    );
});

test("Test UPDATE on refreshable binding throws", async () => {
    await new Runner(
        `LET refreshableUpd = { UNWIND [{id:1}] AS r RETURN r.id AS id } REFRESH EVERY 1 MINUTE`
    ).run();
    await expect(new Runner(`UPDATE refreshableUpd = 9`).run()).rejects.toThrow(/is refreshable/);
    await new Runner("DROP BINDING refreshableUpd").run();
});

test("Test MERGE on refreshable binding throws", async () => {
    await new Runner(
        `LET refreshableMerge = { UNWIND [{id:1}] AS r RETURN r.id AS id } REFRESH EVERY 1 MINUTE`
    ).run();
    await expect(
        new Runner(
            `MERGE INTO refreshableMerge AS t USING [{id:2}] AS s ON id WHEN MATCHED THEN UPDATE SET .id = s.id`
        ).run()
    ).rejects.toThrow(/is refreshable/);
    await new Runner("DROP BINDING refreshableMerge").run();
});

test("Test LET REFRESH EVERY parses all supported units to milliseconds", async () => {
    const cases: { unit: string; amount: number; expected: number }[] = [
        { unit: "SECOND", amount: 1, expected: 1_000 },
        { unit: "SECONDS", amount: 30, expected: 30_000 },
        { unit: "MINUTE", amount: 1, expected: 60_000 },
        { unit: "MINUTES", amount: 5, expected: 300_000 },
        { unit: "HOUR", amount: 1, expected: 3_600_000 },
        { unit: "HOURS", amount: 2, expected: 7_200_000 },
        { unit: "DAY", amount: 1, expected: 86_400_000 },
        { unit: "DAYS", amount: 3, expected: 259_200_000 },
    ];
    const bindings = Bindings.getInstance();
    for (const { unit, amount, expected } of cases) {
        const name = `letRefreshUnit_${unit}_${amount}`;
        await new Runner(
            `LET ${name} = { UNWIND [{id:1}] AS r RETURN r.id AS id } REFRESH EVERY ${amount} ${unit}`
        ).run();
        const entry = bindings.getEntry(name);
        expect(entry).toBeDefined();
        expect(entry!.isRefreshable).toBe(true);
        expect(entry!.refreshEveryMs).toBe(expected);
        await new Runner(`DROP BINDING ${name}`).run();
    }
});

test("Test LET REFRESH EVERY re-executes sub-query after TTL elapses", async () => {
    _letRefreshCounter.count = 0;
    await new Runner(
        `LET letTtlRefresh = { CALL refreshletcountergen() YIELD id RETURN id } REFRESH EVERY 1 SECOND`
    ).run();

    await new Runner("LOAD JSON FROM letTtlRefresh AS x RETURN x.id AS id").run();
    await new Runner("LOAD JSON FROM letTtlRefresh AS x RETURN x.id AS id").run();
    expect(_letRefreshCounter.count).toBe(1);

    await new Promise<void>((resolve) => setTimeout(resolve, 1100));

    await new Runner("LOAD JSON FROM letTtlRefresh AS x RETURN x.id AS id").run();
    expect(_letRefreshCounter.count).toBe(2);

    await new Runner("DROP BINDING letTtlRefresh").run();
});

// =====================================================================
// Column-level lineage (info.returns) — bridges AST-level lineage with
// runtime row provenance for per-cell traceability.
// =====================================================================

test("Test info.returns maps each output column to its alias.property reference", async () => {
    await new Runner(`
        CREATE VIRTUAL (:ColLinCity) AS {
            UNWIND [{id: 'nyc', name: 'New York', country: 'US'}] AS c
            RETURN c.id AS id, c.name AS name, c.country AS country
        }
    `).run();
    const runner = new Runner(`
        MATCH (c:ColLinCity)
        RETURN c.name AS origin, c.country AS region
    `);
    const info = runner.metadata.info!;
    expect(info.returns).toEqual({
        origin: {
            references: [{ alias: "c", kind: "node", labels: ["ColLinCity"], property: "name" }],
            kind: "property",
        },
        region: {
            references: [{ alias: "c", kind: "node", labels: ["ColLinCity"], property: "country" }],
            kind: "property",
        },
    });
    await new Runner("DELETE VIRTUAL (:ColLinCity)").run();
});

test("Test info.returns kind='literal' for pure literal columns", () => {
    const runner = new Runner(`WITH 1 AS x RETURN 42 AS answer, 'hi' AS greeting`);
    const info = runner.metadata.info!;
    expect(info.returns.answer).toEqual({ references: [], kind: "literal" });
    expect(info.returns.greeting).toEqual({ references: [], kind: "literal" });
});

test("Test info.returns kind='expression' when a column combines multiple references", async () => {
    await new Runner(`
        CREATE VIRTUAL (:ColLinPerson) AS {
            UNWIND [{id: 1, first: 'Ada', last: 'Lovelace'}] AS r
            RETURN r.id AS id, r.first AS first, r.last AS last
        }
    `).run();
    const runner = new Runner(`
        MATCH (p:ColLinPerson)
        RETURN p.first + ' ' + p.last AS fullName
    `);
    const info = runner.metadata.info!;
    expect(info.returns.fullName.kind).toBe("expression");
    expect(info.returns.fullName.references).toEqual(
        expect.arrayContaining([
            { alias: "p", kind: "node", labels: ["ColLinPerson"], property: "first" },
            { alias: "p", kind: "node", labels: ["ColLinPerson"], property: "last" },
        ])
    );
    expect(info.returns.fullName.references.length).toBe(2);
    await new Runner("DELETE VIRTUAL (:ColLinPerson)").run();
});

test("Test info.returns kind='aggregate' surfaces the function name and inner references", async () => {
    await new Runner(`
        CREATE VIRTUAL (:ColLinAggCity) AS {
            UNWIND [{id: 'a', country: 'US'}, {id: 'b', country: 'US'}] AS r
            RETURN r.id AS id, r.country AS country
        }
    `).run();
    const runner = new Runner(`
        MATCH (c:ColLinAggCity)
        RETURN c.country AS country, count(c) AS n, collect(c.id) AS ids
    `);
    const info = runner.metadata.info!;
    expect(info.returns.country.kind).toBe("property");
    expect(info.returns.n.kind).toBe("aggregate");
    expect(info.returns.n.aggregate).toBe("count");
    // count(c) has no Lookup so references stay empty.
    expect(info.returns.n.references).toEqual([]);
    expect(info.returns.ids.kind).toBe("aggregate");
    expect(info.returns.ids.aggregate).toBe("collect");
    expect(info.returns.ids.references).toEqual([
        { alias: "c", kind: "node", labels: ["ColLinAggCity"], property: "id" },
    ]);
    await new Runner("DELETE VIRTUAL (:ColLinAggCity)").run();
});

test("Test info.returns covers relationship references", async () => {
    await new Runner(`
        CREATE VIRTUAL (:ColLinRelCity) AS {
            UNWIND [{id: 'nyc'}, {id: 'lax'}] AS c RETURN c.id AS id
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:ColLinRelCity)-[:COL_LIN_FLIGHT]-(:ColLinRelCity) AS {
            UNWIND [{left_id: 'nyc', right_id: 'lax', airline: 'AA'}] AS f
            RETURN f.left_id AS left_id, f.right_id AS right_id, f.airline AS airline
        }
    `).run();
    const runner = new Runner(`
        MATCH (a:ColLinRelCity)-[r:COL_LIN_FLIGHT]->(b:ColLinRelCity)
        RETURN r.airline AS airline
    `);
    const info = runner.metadata.info!;
    expect(info.returns).toEqual({
        airline: {
            references: [
                {
                    alias: "r",
                    kind: "relationship",
                    labels: ["COL_LIN_FLIGHT"],
                    property: "airline",
                },
            ],
            kind: "property",
        },
    });
    await new Runner("DELETE VIRTUAL (:ColLinRelCity)-[:COL_LIN_FLIGHT]-(:ColLinRelCity)").run();
    await new Runner("DELETE VIRTUAL (:ColLinRelCity)").run();
});

test("Test info.returns combined with provenance traces each cell to its source data", async () => {
    await new Runner(`
        CREATE VIRTUAL (:ColTraceCity) AS {
            UNWIND [
                {id: 'nyc', name: 'New York', country: 'US'},
                {id: 'lhr', name: 'London', country: 'UK'}
            ] AS c
            RETURN c.id AS id, c.name AS name, c.country AS country
        }
    `).run();
    const runner = new Runner(
        `
        MATCH (c:ColTraceCity)
        WHERE c.country = 'US'
        RETURN c.name AS origin, c.country AS region
    `,
        null,
        null,
        { provenance: true }
    );
    await runner.run();

    // For each output cell we reconstruct: value → source alias →
    // node id → matched property value, using info.returns + provenance.
    const info = runner.metadata.info!;
    expect(runner.results.length).toBe(1);
    const row = runner.results[0];
    const prov = runner.provenance[0];
    for (const [column, value] of Object.entries(row)) {
        const lineage = info.returns[column];
        expect(lineage).toBeDefined();
        expect(lineage.references.length).toBeGreaterThan(0);
        const ref = lineage.references[0];
        const binding = prov.nodes.find((n) => n.alias === ref.alias);
        expect(binding).toBeDefined();
        expect(binding!.label).toBe(ref.labels[0]);
        // The matched property value must equal the column value because
        // this RETURN is a direct alias.prop projection.
        expect(binding!.properties![ref.property]).toBe(value);
    }
    await new Runner("DELETE VIRTUAL (:ColTraceCity)").run();
});

test("Test info.returns is empty for queries without RETURN", () => {
    const runner = new Runner(`
        CREATE VIRTUAL (:ColLinEmpty) AS { UNWIND [{id: 1}] AS r RETURN r.id AS id }
    `);
    const info = runner.metadata.info!;
    expect(info.returns).toEqual({});
});

test("Test info.returns is a deep copy", () => {
    const runner = new Runner(`WITH 1 AS x RETURN x AS y`);
    const info1 = runner.metadata.info!;
    info1.returns.injected = { references: [], kind: "literal" };
    if (info1.returns.y) {
        info1.returns.y.references.push({
            alias: "MUT",
            kind: "node",
            labels: ["MUT"],
            property: "MUT",
        });
    }
    const info2 = runner.metadata.info!;
    expect(info2.returns.injected).toBeUndefined();
    expect(info2.returns.y.references).toEqual([]);
});

// =====================================================================
// Column-level lineage across UNION / UNION ALL — each branch is an
// independent sub-pipeline, so the crawler must descend into both and
// merge their per-column references (and labels / properties).
// =====================================================================

test("Test info.returns merges alias.property references from both UNION branches", async () => {
    await new Runner(`
        CREATE VIRTUAL (:ColUnionCity) AS {
            UNWIND [{id: 'nyc', name: 'New York', country: 'US'}] AS c
            RETURN c.id AS id, c.name AS name, c.country AS country
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:ColUnionTown) AS {
            UNWIND [{id: 'rye', name: 'Rye', region: 'NY'}] AS t
            RETURN t.id AS id, t.name AS name, t.region AS region
        }
    `).run();
    const runner = new Runner(`
        MATCH (a:ColUnionCity) RETURN a.name AS name
        UNION
        MATCH (b:ColUnionTown) RETURN b.name AS name
    `);
    const info = runner.metadata.info!;
    // The output column draws from both branches.
    expect(Object.keys(info.returns)).toEqual(["name"]);
    expect(info.returns.name.kind).toBe("property");
    expect(info.returns.name.references).toEqual(
        expect.arrayContaining([
            { alias: "a", kind: "node", labels: ["ColUnionCity"], property: "name" },
            { alias: "b", kind: "node", labels: ["ColUnionTown"], property: "name" },
        ])
    );
    expect(info.returns.name.references.length).toBe(2);
    // Labels / properties from both branches are extracted, not just one.
    expect(info.node_labels).toEqual(expect.arrayContaining(["ColUnionCity", "ColUnionTown"]));
    expect(info.node_properties.ColUnionCity).toEqual(["name"]);
    expect(info.node_properties.ColUnionTown).toEqual(["name"]);
    await new Runner("DELETE VIRTUAL (:ColUnionCity)").run();
    await new Runner("DELETE VIRTUAL (:ColUnionTown)").run();
});

test("Test info.returns merges branches for UNION ALL too", async () => {
    await new Runner(`
        CREATE VIRTUAL (:ColUnionAllCity) AS {
            UNWIND [{id: 'nyc', name: 'New York'}] AS c
            RETURN c.id AS id, c.name AS name
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:ColUnionAllTown) AS {
            UNWIND [{id: 'rye', name: 'Rye'}] AS t
            RETURN t.id AS id, t.name AS name
        }
    `).run();
    const runner = new Runner(`
        MATCH (a:ColUnionAllCity) RETURN a.name AS name
        UNION ALL
        MATCH (b:ColUnionAllTown) RETURN b.name AS name
    `);
    const info = runner.metadata.info!;
    expect(info.returns.name.kind).toBe("property");
    expect(info.returns.name.references).toEqual(
        expect.arrayContaining([
            { alias: "a", kind: "node", labels: ["ColUnionAllCity"], property: "name" },
            { alias: "b", kind: "node", labels: ["ColUnionAllTown"], property: "name" },
        ])
    );
    expect(info.returns.name.references.length).toBe(2);
    await new Runner("DELETE VIRTUAL (:ColUnionAllCity)").run();
    await new Runner("DELETE VIRTUAL (:ColUnionAllTown)").run();
});

test("Test info.returns merges three-way nested UNION branches", async () => {
    await new Runner(`
        CREATE VIRTUAL (:ColUnionA) AS { UNWIND [{id: 1, name: 'a'}] AS r RETURN r.id AS id, r.name AS name }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:ColUnionB) AS { UNWIND [{id: 2, name: 'b'}] AS r RETURN r.id AS id, r.name AS name }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:ColUnionC) AS { UNWIND [{id: 3, name: 'c'}] AS r RETURN r.id AS id, r.name AS name }
    `).run();
    const runner = new Runner(`
        MATCH (a:ColUnionA) RETURN a.name AS name
        UNION
        MATCH (b:ColUnionB) RETURN b.name AS name
        UNION
        MATCH (c:ColUnionC) RETURN c.name AS name
    `);
    const info = runner.metadata.info!;
    expect(info.returns.name.references).toEqual(
        expect.arrayContaining([
            { alias: "a", kind: "node", labels: ["ColUnionA"], property: "name" },
            { alias: "b", kind: "node", labels: ["ColUnionB"], property: "name" },
            { alias: "c", kind: "node", labels: ["ColUnionC"], property: "name" },
        ])
    );
    expect(info.returns.name.references.length).toBe(3);
    await new Runner("DELETE VIRTUAL (:ColUnionA)").run();
    await new Runner("DELETE VIRTUAL (:ColUnionB)").run();
    await new Runner("DELETE VIRTUAL (:ColUnionC)").run();
});

test("Test info.returns falls back to kind='expression' when UNION branches disagree", async () => {
    await new Runner(`
        CREATE VIRTUAL (:ColUnionMixed) AS {
            UNWIND [{id: 'nyc', name: 'New York'}] AS c
            RETURN c.id AS id, c.name AS name
        }
    `).run();
    const runner = new Runner(`
        WITH 'literal' AS name RETURN name
        UNION
        MATCH (c:ColUnionMixed) RETURN c.name AS name
    `);
    const info = runner.metadata.info!;
    // literal (left) + property (right) → expression, with the property
    // reference still surfaced.
    expect(info.returns.name.kind).toBe("expression");
    expect(info.returns.name.references).toEqual([
        { alias: "c", kind: "node", labels: ["ColUnionMixed"], property: "name" },
    ]);
    await new Runner("DELETE VIRTUAL (:ColUnionMixed)").run();
});

test("Test info.returns kind='aggregate' when either UNION branch aggregates", async () => {
    await new Runner(`
        CREATE VIRTUAL (:ColUnionAgg) AS {
            UNWIND [{id: 'a', country: 'US'}, {id: 'b', country: 'US'}] AS r
            RETURN r.id AS id, r.country AS country
        }
    `).run();
    const runner = new Runner(`
        MATCH (c:ColUnionAgg) RETURN count(c) AS total
        UNION
        MATCH (c:ColUnionAgg) RETURN count(c) AS total
    `);
    const info = runner.metadata.info!;
    expect(info.returns.total.kind).toBe("aggregate");
    expect(info.returns.total.aggregate).toBe("count");
    await new Runner("DELETE VIRTUAL (:ColUnionAgg)").run();
});

// =====================================================================
// traceRow() / lineage() - convenience methods that bundle structural
// column lineage (info.returns) with row-level provenance.
// =====================================================================

test("Test traceRow pairs each output column with its lineage and matching node bindings", async () => {
    await new Runner(`
        CREATE VIRTUAL (:TraceRowCity) AS {
            UNWIND [
                {id: 'nyc', name: 'New York', country: 'US'},
                {id: 'lhr', name: 'London', country: 'UK'}
            ] AS c
            RETURN c.id AS id, c.name AS name, c.country AS country
        }
    `).run();
    const runner = new Runner(
        `
        MATCH (c:TraceRowCity)
        WHERE c.country = 'US'
        RETURN c.name AS origin, c.country AS region
    `,
        null,
        null,
        { provenance: true }
    );
    await runner.run();

    expect(runner.results.length).toBe(1);
    const trace = runner.traceRow(0);
    expect(Object.keys(trace).sort()).toEqual(["origin", "region"]);

    expect(trace.origin.column).toBe("origin");
    expect(trace.origin.value).toBe("New York");
    expect(trace.origin.lineage!.kind).toBe("property");
    expect(trace.origin.lineage!.references).toEqual([
        { alias: "c", kind: "node", labels: ["TraceRowCity"], property: "name" },
    ]);
    expect(trace.origin.bindings.length).toBe(1);
    expect(trace.origin.bindings[0].reference.alias).toBe("c");
    expect(trace.origin.bindings[0].reference.property).toBe("name");
    expect(trace.origin.bindings[0].value).toBe("New York");
    expect(trace.origin.bindings[0].node!.id).toBe("nyc");
    expect(trace.origin.bindings[0].relationship).toBeUndefined();

    expect(trace.region.value).toBe("US");
    expect(trace.region.bindings[0].value).toBe("US");
    expect(trace.region.bindings[0].node!.properties!.country).toBe("US");

    await new Runner("DELETE VIRTUAL (:TraceRowCity)").run();
});

test("Test traceRow for an expression column lists all contributing references", async () => {
    await new Runner(`
        CREATE VIRTUAL (:TraceRowPerson) AS {
            UNWIND [{id: 1, first: 'Ada', last: 'Lovelace'}] AS r
            RETURN r.id AS id, r.first AS first, r.last AS last
        }
    `).run();
    const runner = new Runner(
        `
        MATCH (p:TraceRowPerson)
        RETURN p.first + ' ' + p.last AS fullName
    `,
        null,
        null,
        { provenance: true }
    );
    await runner.run();

    const trace = runner.traceRow(0);
    expect(trace.fullName.value).toBe("Ada Lovelace");
    expect(trace.fullName.lineage!.kind).toBe("expression");
    expect(trace.fullName.bindings.length).toBe(2);
    const byProp = Object.fromEntries(
        trace.fullName.bindings.map((b) => [b.reference.property, b.value])
    );
    expect(byProp.first).toBe("Ada");
    expect(byProp.last).toBe("Lovelace");
    // Both bindings reference the same matched node.
    expect(trace.fullName.bindings[0].node!.id).toBe(trace.fullName.bindings[1].node!.id);

    await new Runner("DELETE VIRTUAL (:TraceRowPerson)").run();
});

test("Test traceRow for an aggregate column surfaces one binding per input row", async () => {
    await new Runner(`
        CREATE VIRTUAL (:TraceRowAggCity) AS {
            UNWIND [
                {id: 'a', country: 'US'},
                {id: 'b', country: 'US'},
                {id: 'c', country: 'US'}
            ] AS r
            RETURN r.id AS id, r.country AS country
        }
    `).run();
    const runner = new Runner(
        `
        MATCH (c:TraceRowAggCity)
        RETURN c.country AS country, collect(c.id) AS ids
    `,
        null,
        null,
        { provenance: true }
    );
    await runner.run();

    expect(runner.results.length).toBe(1);
    const trace = runner.traceRow(0);
    expect(trace.country.lineage!.kind).toBe("property");
    expect(trace.country.value).toBe("US");

    expect(trace.ids.lineage!.kind).toBe("aggregate");
    expect(trace.ids.lineage!.aggregate).toBe("collect");
    expect(trace.ids.value).toEqual(["a", "b", "c"]);
    // One binding per contributing input row.
    expect(trace.ids.bindings.length).toBe(3);
    const idValues = trace.ids.bindings.map((b) => b.value).sort();
    expect(idValues).toEqual(["a", "b", "c"]);
    for (const b of trace.ids.bindings) {
        expect(b.reference.property).toBe("id");
        expect(b.node).toBeDefined();
    }

    await new Runner("DELETE VIRTUAL (:TraceRowAggCity)").run();
});

test("Test traceRow for a literal column has lineage but no bindings", () => {
    const runner = new Runner(`WITH 1 AS x RETURN 42 AS answer`, null, null, {
        provenance: true,
    });
    return runner.run().then(() => {
        const trace = runner.traceRow(0);
        expect(trace.answer.value).toBe(42);
        expect(trace.answer.lineage).toEqual({ references: [], kind: "literal" });
        expect(trace.answer.bindings).toEqual([]);
    });
});

test("Test traceRow returns empty bindings when provenance is disabled", async () => {
    await new Runner(`
        CREATE VIRTUAL (:TraceRowNoProv) AS {
            UNWIND [{id: 1, name: 'a'}] AS r RETURN r.id AS id, r.name AS name
        }
    `).run();
    const runner = new Runner(`MATCH (c:TraceRowNoProv) RETURN c.name AS n`);
    await runner.run();

    const trace = runner.traceRow(0);
    expect(trace.n.value).toBe("a");
    // Lineage is still populated (structural, always-on).
    expect(trace.n.lineage!.kind).toBe("property");
    expect(trace.n.lineage!.references[0].alias).toBe("c");
    // But no row bindings, because provenance wasn't requested.
    expect(trace.n.bindings).toEqual([]);

    await new Runner("DELETE VIRTUAL (:TraceRowNoProv)").run();
});

test("Test traceRow surfaces relationship bindings with the matching hop value", async () => {
    await new Runner(`
        CREATE VIRTUAL (:TraceRowRelCity) AS {
            UNWIND [{id: 'nyc'}, {id: 'lax'}] AS c RETURN c.id AS id
        }
    `).run();
    await new Runner(`
        CREATE VIRTUAL (:TraceRowRelCity)-[:TRACE_ROW_FLIGHT]-(:TraceRowRelCity) AS {
            UNWIND [{left_id: 'nyc', right_id: 'lax', airline: 'AA'}] AS f
            RETURN f.left_id AS left_id, f.right_id AS right_id, f.airline AS airline
        }
    `).run();
    const runner = new Runner(
        `
        MATCH (a:TraceRowRelCity)-[r:TRACE_ROW_FLIGHT]->(b:TraceRowRelCity)
        RETURN r.airline AS airline
    `,
        null,
        null,
        { provenance: true }
    );
    await runner.run();

    const trace = runner.traceRow(0);
    expect(trace.airline.value).toBe("AA");
    expect(trace.airline.bindings.length).toBe(1);
    const bound = trace.airline.bindings[0];
    expect(bound.reference.kind).toBe("relationship");
    expect(bound.reference.property).toBe("airline");
    expect(bound.relationship).toBeDefined();
    expect(bound.node).toBeUndefined();
    expect(bound.value).toBe("AA");
    expect(bound.relationship!.hops[0].properties!.airline).toBe("AA");

    await new Runner(
        "DELETE VIRTUAL (:TraceRowRelCity)-[:TRACE_ROW_FLIGHT]-(:TraceRowRelCity)"
    ).run();
    await new Runner("DELETE VIRTUAL (:TraceRowRelCity)").run();
});

test("Test traceRow throws RangeError when rowIndex is out of bounds", async () => {
    const runner = new Runner(`WITH 1 AS x RETURN x AS y`, null, null, { provenance: true });
    await runner.run();
    expect(() => runner.traceRow(-1)).toThrow(RangeError);
    expect(() => runner.traceRow(1)).toThrow(RangeError);
});

test("Test lineage() returns columns and aligned rows for every result", async () => {
    await new Runner(`
        CREATE VIRTUAL (:LineageReportCity) AS {
            UNWIND [
                {id: 'a', name: 'Alpha', country: 'US'},
                {id: 'b', name: 'Bravo', country: 'UK'}
            ] AS r
            RETURN r.id AS id, r.name AS name, r.country AS country
        }
    `).run();
    const runner = new Runner(
        `
        MATCH (c:LineageReportCity)
        RETURN c.name AS name, c.country AS country
    `,
        null,
        null,
        { provenance: true }
    );
    await runner.run();

    const report = runner.lineage();
    expect(Object.keys(report.columns).sort()).toEqual(["country", "name"]);
    expect(report.columns.name.kind).toBe("property");
    expect(report.columns.country.kind).toBe("property");

    expect(report.rows.length).toBe(2);
    // Each row trace contains the same columns as the structural map.
    for (let i = 0; i < report.rows.length; i++) {
        expect(Object.keys(report.rows[i]).sort()).toEqual(["country", "name"]);
        expect(report.rows[i].name.value).toBe(runner.results[i].name);
        expect(report.rows[i].country.value).toBe(runner.results[i].country);
        expect(report.rows[i].name.bindings[0].node!.id).toBe(
            report.rows[i].country.bindings[0].node!.id
        );
    }

    await new Runner("DELETE VIRTUAL (:LineageReportCity)").run();
});

test("Test lineage() columns and traces are deep copies (callers can mutate freely)", async () => {
    await new Runner(`
        CREATE VIRTUAL (:LineageCopyCity) AS {
            UNWIND [{id: 'x', name: 'X'}] AS r RETURN r.id AS id, r.name AS name
        }
    `).run();
    const runner = new Runner(`MATCH (c:LineageCopyCity) RETURN c.name AS name`, null, null, {
        provenance: true,
    });
    await runner.run();

    const first = runner.lineage();
    first.columns.name.references.push({
        alias: "MUT",
        kind: "node",
        labels: ["MUT"],
        property: "MUT",
    });
    first.columns.injected = { references: [], kind: "literal" };
    first.rows[0].name.lineage!.references.push({
        alias: "MUT2",
        kind: "node",
        labels: ["MUT2"],
        property: "MUT2",
    });

    const second = runner.lineage();
    expect(second.columns.name.references).toEqual([
        { alias: "c", kind: "node", labels: ["LineageCopyCity"], property: "name" },
    ]);
    expect(second.columns.injected).toBeUndefined();
    expect(second.rows[0].name.lineage!.references.length).toBe(1);

    await new Runner("DELETE VIRTUAL (:LineageCopyCity)").run();
});

test("Test lineage() returns empty rows when query produces no results", async () => {
    await new Runner(`
        CREATE VIRTUAL (:LineageEmpty) AS {
            UNWIND [] AS r RETURN r.id AS id
        }
    `).run();
    const runner = new Runner(`MATCH (c:LineageEmpty) RETURN c.id AS id`, null, null, {
        provenance: true,
    });
    await runner.run();

    const report = runner.lineage();
    expect(report.rows).toEqual([]);
    expect(report.columns.id.kind).toBe("property");

    await new Runner("DELETE VIRTUAL (:LineageEmpty)").run();
});

test("Test info.sources chases LET bindings to their underlying LOAD sources", async () => {
    const fs = require("fs");
    const path = require("path");
    const os = require("os");
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "flowquery-letchain-"));
    const filePath = path.join(tmpDir, "cities.json");
    fs.writeFileSync(
        filePath,
        JSON.stringify([
            { id: "nyc", name: "New York" },
            { id: "lhr", name: "London" },
        ])
    );
    const fileUri = "file://" + filePath.replace(/\\/g, "/");
    try {
        const runner = new Runner(`
            LET letChainCities = { LOAD JSON FROM "${fileUri}" AS c RETURN c.id AS id, c.name AS name };
            CREATE VIRTUAL (:LetChainCity) AS {
                LOAD JSON FROM letChainCities AS c RETURN c.id AS id, c.name AS name
            };
            MATCH (c:LetChainCity) RETURN c.name AS name ORDER BY name
        `);
        await runner.run();

        const info = runner.metadata.info!;
        expect(info.nodes.LetChainCity).toBeDefined();
        const sources = info.nodes.LetChainCity.sources;
        expect(sources).toContain("let://letChainCities");
        expect(sources).toContain(fileUri);
        expect(info.sources).toEqual(expect.arrayContaining(["let://letChainCities", fileUri]));
    } finally {
        await new Runner("DELETE VIRTUAL (:LetChainCity); DROP BINDING letChainCities").run();
        fs.unlinkSync(filePath);
        fs.rmdirSync(tmpDir);
    }
});

test("Test provenance chains data_sources from a virtual back through a LET binding to the original LOAD", async () => {
    const fs = require("fs");
    const path = require("path");
    const os = require("os");
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "flowquery-letprov-"));
    const filePath = path.join(tmpDir, "cities.json");
    fs.writeFileSync(
        filePath,
        JSON.stringify([
            { id: "nyc", name: "New York" },
            { id: "lhr", name: "London" },
        ])
    );
    const fileUri = "file://" + filePath.replace(/\\/g, "/");
    try {
        await new Runner(
            `LET letProvCities = { LOAD JSON FROM "${fileUri}" AS c RETURN c.id AS id, c.name AS name }`
        ).run();
        await new Runner(`
            CREATE VIRTUAL (:LetProvCity) AS {
                LOAD JSON FROM letProvCities AS c RETURN c.id AS id, c.name AS name
            }
        `).run();

        const runner = new Runner(
            `MATCH (c:LetProvCity) WHERE c.id = 'nyc' RETURN c.name AS name`,
            null,
            null,
            { provenance: true }
        );
        await runner.run();
        expect(runner.results).toEqual([{ name: "New York" }]);

        const prov = runner.provenance![0];
        expect(prov.nodes.length).toBe(1);
        const virtualSource = prov.nodes[0].source;
        expect(virtualSource).toBeDefined();
        // Inner virtual provenance segment carries a data_sources entry
        // pointing at the LET binding the virtual loaded from.
        expect(virtualSource!.data_sources).toBeDefined();
        const letDS = virtualSource!.data_sources!.find((d) => d.source === "let://letProvCities");
        expect(letDS).toBeDefined();
        // That binding's own provenance segment carries a data_sources
        // entry pointing at the original file URL.
        expect(letDS!.source_provenance).toBeDefined();
        const fileDS = letDS!.source_provenance!.data_sources!.find((d) => d.source === fileUri);
        expect(fileDS).toBeDefined();
    } finally {
        await new Runner("DELETE VIRTUAL (:LetProvCity); DROP BINDING letProvCities").run();
        fs.unlinkSync(filePath);
        fs.rmdirSync(tmpDir);
    }
});

test("Variable and label spelled like the same keyword", async () => {
    await new Runner(
        "CREATE VIRTUAL (:Order) AS { UNWIND [{id: 1, total: 5}] AS r RETURN r.id AS id, r.total AS total }"
    ).run();
    try {
        const runner = new Runner("MATCH (order:Order) RETURN order.total AS total");
        await runner.run();
        expect(runner.results).toEqual([{ total: 5 }]);
    } finally {
        await new Runner("DELETE VIRTUAL (:Order)").run();
    }
});
