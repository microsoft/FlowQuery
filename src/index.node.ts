/**
 * FlowQuery - A declarative query language for data processing pipelines.
 *
 * This is the main entry point for the FlowQuery Node.js library usage.
 *
 * @packageDocumentation
 */
import { default as FlowQuery } from "./compute/flowquery";
import { CellBindingTrace, CellTrace, LineageReport, RunnerMetadata } from "./compute/runner";
import Function from "./parsing/functions/function";
import FunctionFactory, { AsyncDataProvider } from "./parsing/functions/function_factory";
import {
    FunctionMetadata,
    OutputSchema,
    ParameterSchema,
} from "./parsing/functions/function_metadata";
import {
    ColumnLineage,
    ColumnReference,
    NodeInfo,
    RelationshipInfo,
    StatementInfo,
} from "./parsing/statement_info_crawler";

/**
 * List all registered functions with their metadata.
 *
 * @param options - Optional filter options
 * @returns Array of function metadata
 */
FlowQuery.listFunctions = function (options?: {
    category?: string;
    asyncOnly?: boolean;
    syncOnly?: boolean;
}): FunctionMetadata[] {
    return FunctionFactory.listFunctions(options);
};

/**
 * Get metadata for a specific function.
 *
 * @param name - The function name
 * @returns Function metadata or undefined
 */
FlowQuery.getFunctionMetadata = function (name: string): FunctionMetadata | undefined {
    return FunctionFactory.getMetadata(name);
};

/**
 * Base Function class for creating custom plugin functions.
 */
FlowQuery.Function = Function;

export default FlowQuery;
export {
    FlowQuery,
    Function,
    FunctionFactory,
    AsyncDataProvider,
    FunctionMetadata,
    ParameterSchema,
    OutputSchema,
    RunnerMetadata,
    StatementInfo,
    NodeInfo,
    RelationshipInfo,
    ColumnLineage,
    ColumnReference,
    CellTrace,
    CellBindingTrace,
    LineageReport,
};

// Backend-aware virtual source contract
export {
    SOURCE_CONTRACT_VERSION,
    PREDICATE_OPERATORS,
    STRING_ORDERINGS,
    normalizeCapabilities,
    SourceError,
    SourceCapabilityError,
    SourceResponseError,
    SourceUnsupportedError,
    QueryCancelledError,
    cursorPages,
    matchesPredicate,
} from "./graph/source_provider";
export type {
    SourceRow,
    StringOrdering,
    DeclaredSourceCapabilities,
    PredicateOperator,
    SourcePredicate,
    PredicateCapabilities,
    NodeSourceCapabilities,
    RelationshipSourceCapabilities,
    NodeScanRequest,
    NodeLookupRequest,
    RelationshipScanRequest,
    RelationshipExpandRequest,
    NodeSourceRequest,
    RelationshipSourceRequest,
    SourceReadContext,
    SourceResult,
    NodeSourceProvider,
    RelationshipSourceProvider,
} from "./graph/source_provider";
export type { SourceOptions, SourceStats, SourcePlan } from "./graph/source_context";
export type { FunctionContext } from "./parsing/functions/async_function";
// LOAD security policy
export { LoadPolicyError } from "./parsing/operations/load_policy";
export type { LoadPolicy } from "./parsing/operations/load_policy";
// Declarative writes (change sets sent to a definition's backend function)
export { WRITE_CONTRACT_VERSION } from "./graph/write_set";
export type { WriteChange, WriteRequest, WriteResult } from "./graph/write_set";
// Built-in in-memory graph store (USE GRAPH memorygraph($request))
export { default as MemoryGraph } from "./parsing/functions/memorygraph";
export type { default as MemoryGraphStore } from "./graph/memory_graph_store";
