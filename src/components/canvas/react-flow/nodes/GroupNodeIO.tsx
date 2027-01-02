import React from 'react';
import { Handle, Position } from '@xyflow/react';
import {
  handleGroupRectClick,
  handleGroupSquareClick,
  handleGroupDoubleClick,
  resolveProxyFlowInfo,
  type ProxyFlowValue,
  type ProxyFlowContext,
} from './groupNodeIOHelpers';
import { isRecipeNode } from '../../../../types/nodes';
import type { CanvasNode, HandleRef } from '../../../../types/nodes';
import type { HandleDataType, Recipe } from '../../../../types/data';
import type { GameVersion } from '../../../../data/gameVersions';
import { getProductName, resolveActiveRecipe } from '../../../../data/lookup';
import { useUIStore } from '../../../../stores/useUIStore';
import { useFlowStore } from '../../../../stores/useFlowStore';
import { useFlowResultStore } from '../../../../stores/useFlowResultStore';
import { useGlobalSettingsStore } from '../../../../stores/useGlobalSettingsStore';
import { useDataStore } from '../../../../stores/useDataStore';
import { buildHandleId, parseHandleId } from '../../../../utils/idGenerator';
import styles from './RecipeNode.module.css';
import { useShallow } from 'zustand/react/shallow';
import { PortSummaryRect } from './PortSummaryRect';
import { addProductVersionLabel } from '../../../../utils/productVersionLabel';
import {
  NODE_WIDTH,
  SIDE_PADDING,
  COLUMN_GAP,
  RECT_HEIGHT,
  RECT_GAP,
} from '../../../../constants/layoutConstants';

interface GroupNodeIOProps {
  nodeId: string;
  inputProxyHandleIds: string[];
  outputProxyHandleIds: string[];
}

interface GroupNodeIOHandleProps {
  refVal: HandleRef;
  nodeId: string;
  isFlipped: boolean;
  top: number;
  position: Position;
  handleDataType: HandleDataType | '';
  onSquareClick: (e: React.MouseEvent, handleId: string) => void;
  onDoubleClick: (ref: HandleRef) => void;
}

function GroupNodeIOHandle({
  refVal,
  nodeId,
  isFlipped,
  top,
  position,
  handleDataType,
  onSquareClick,
  onDoubleClick,
}: GroupNodeIOHandleProps) {
  const handleId = buildHandleId(nodeId, refVal.side, refVal.index);
  const handleTypeClass = handleDataType
    ? ` ${styles[`recipe-node-io__handle--${handleDataType}`]}`
    : '';
  const wrapperStyle = {
    top,
    ...(refVal.side === 'input'
      ? { left: 'var(--theme-handle-left)', transform: 'var(--theme-handle-transform-left)' }
      : {
          right: 'var(--theme-handle-right)',
          transform: 'var(--theme-handle-transform-right)',
        }),
  } as React.CSSProperties;

  return (
    <div className={styles['recipe-node-io__handle-shell']} style={wrapperStyle}>
      <Handle
        type={refVal.side === 'input' ? 'target' : 'source'}
        position={position}
        id={handleId}
        className={`${styles['recipe-node-io__handle']} ${styles[`recipe-node-io__handle--${refVal.side}`]}${
          isFlipped ? ` ${styles['recipe-node-io__handle--flipped']}` : ''
        }${handleTypeClass}`}
        data-handle-type={handleDataType || undefined}
        data-tutorial-handle-id={handleId}
        data-tutorial-handle-node-id={nodeId}
        data-tutorial-handle-side={refVal.side}
        data-tutorial-handle-index={refVal.index}
        style={{
          width: 'var(--theme-handle-size)',
          height: 'var(--theme-handle-size)',
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
        }}
        onClick={(e) => onSquareClick(e, handleId)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onDoubleClick(refVal);
        }}
      />
    </div>
  );
}

export function GroupNodeIO({
  nodeId,
  inputProxyHandleIds,
  outputProxyHandleIds,
}: GroupNodeIOProps) {
  const dbVersion = useDataStore((s) => s.dbVersion);
  const currentGameVersion = useGlobalSettingsStore((s) => s.settings.gameVersion);
  const rateMode = useUIStore((s) => s.rateMode);
  const flowResultGraphVersion = useFlowResultStore((s) => s.graphVersion);
  const flowResultDataDbVersion = useFlowResultStore((s) => s.dataDbVersion);
  const currentGraphVersion = useFlowStore((s) => s.graphVersion);
  const hasFreshSolveSnapshot =
    flowResultGraphVersion === currentGraphVersion && flowResultDataDbVersion === dbVersion;
  const proxyNodes = useFlowStore(
    useShallow((s): Array<CanvasNode | undefined> => {
      const values: Array<CanvasNode | undefined> = [];
      const appendNodeForHandle = (handleId: string): void => {
        const parsed = parseHandleId(handleId);
        values.push(parsed ? s.nodesMap.get(parsed.nodeId) : undefined);
      };

      for (let i = 0; i < inputProxyHandleIds.length; i++) {
        appendNodeForHandle(inputProxyHandleIds[i]);
      }
      for (let i = 0; i < outputProxyHandleIds.length; i++) {
        appendNodeForHandle(outputProxyHandleIds[i]);
      }
      return values;
    }),
  );
  const proxyFlowData = useFlowResultStore(
    useShallow((s): ProxyFlowValue[] => {
      const values: ProxyFlowValue[] = [];
      const appendFlowForHandle = (handleId: string): void => {
        const parsed = parseHandleId(handleId);
        const recipe = parsed ? s.nodeRecipes[parsed.nodeId] : undefined;
        const fallbackProduct =
          parsed && recipe
            ? (parsed.side === 'input' ? recipe.inputs : recipe.outputs)[parsed.index]?.product_id
            : undefined;
        values.push(
          parsed ? s.results.get(parsed.nodeId) : undefined,
          recipe,
          s.resolvedProducts[handleId] ?? fallbackProduct ?? '',
        );
      };

      for (let i = 0; i < inputProxyHandleIds.length; i++) {
        appendFlowForHandle(inputProxyHandleIds[i]);
      }
      for (let i = 0; i < outputProxyHandleIds.length; i++) {
        appendFlowForHandle(outputProxyHandleIds[i]);
      }
      return values;
    }),
  );
  const pendingProductNames = useDataStore(
    useShallow((s) => {
      const names: Record<string, string> = {};
      const collectProduct = (handleId: string, index: number): void => {
        const parsed = parseHandleId(handleId);
        if (!parsed) return;
        const internalNode = proxyNodes[index];
        if (!isRecipeNode(internalNode)) return;
        const flowDataIndex = index * 3;
        const committedRecipe = proxyFlowData[flowDataIndex + 1] as Recipe | undefined;
        const recipe = hasFreshSolveSnapshot
          ? committedRecipe
          : (resolveActiveRecipe(
              internalNode.data.recipeId,
              internalNode.data.settings,
              internalNode.id,
              undefined,
              { gameVersion: internalNode.data.gameVersion },
            ) ?? committedRecipe);
        const list = parsed.side === 'input' ? recipe?.inputs : recipe?.outputs;
        const entry = list?.[parsed.index];
        const staleResolvedProduct = (proxyFlowData[flowDataIndex + 2] as string | undefined) ?? '';
        const productId =
          (hasFreshSolveSnapshot ? staleResolvedProduct : '') || entry?.product_id || '';
        if (!productId || names[productId] !== undefined) return;
        const pending = s.pendingEdits.products[productId];
        if (pending?._tombstone) {
          names[productId] = productId;
        } else if (typeof pending?.name === 'string') {
          names[productId] = pending.name;
        }
      };

      for (let i = 0; i < inputProxyHandleIds.length; i++) {
        collectProduct(inputProxyHandleIds[i], i);
      }
      for (let i = 0; i < outputProxyHandleIds.length; i++) {
        collectProduct(outputProxyHandleIds[i], inputProxyHandleIds.length + i);
      }
      return names;
    }),
  );

  const getDisplayProductName = (productId: string, gameVersion?: GameVersion): string =>
    addProductVersionLabel(
      pendingProductNames[productId] ?? getProductName(productId, gameVersion),
      gameVersion,
      currentGameVersion,
    );

  const leftHandles = inputProxyHandleIds.map((_, index) => ({ side: 'input' as const, index }));
  const rightHandles = outputProxyHandleIds.map((_, index) => ({ side: 'output' as const, index }));

  const leftCount = leftHandles.length;
  const rightCount = rightHandles.length;
  const hasLeft = leftCount > 0;
  const hasRight = rightCount > 0;
  const maxCount = Math.max(leftCount, rightCount, 1);

  const availableWidth = NODE_WIDTH - SIDE_PADDING * 2;
  const leftWidth =
    hasLeft && hasRight
      ? Math.floor((availableWidth - COLUMN_GAP) / 2)
      : hasLeft
        ? availableWidth
        : 0;
  const rightWidth =
    hasLeft && hasRight
      ? Math.floor((availableWidth - COLUMN_GAP) / 2)
      : hasRight
        ? availableWidth
        : 0;

  const ioAreaHeight = maxCount * RECT_HEIGHT + (maxCount - 1) * RECT_GAP + 34;

  const gridTemplateColumns = hasLeft && hasRight ? `${leftWidth}px 1fr ${rightWidth}px` : '1fr';

  const proxyFlowContext: ProxyFlowContext = {
    inputProxyHandleIds,
    outputProxyHandleIds,
    proxyNodes,
    proxyFlowData,
    hasFreshSolveSnapshot,
    rateMode,
    getDisplayProductName,
  };
  const leftProxyInfos = leftHandles.map((ref) => resolveProxyFlowInfo(proxyFlowContext, ref));
  const rightProxyInfos = rightHandles.map((ref) => resolveProxyFlowInfo(proxyFlowContext, ref));

  return (
    <div
      className={styles['recipe-node-io']}
      data-db-version={dbVersion}
      style={{ '--io-area-height': `${ioAreaHeight}px` } as React.CSSProperties}
    >
      <div
        className={styles['recipe-node-io__columns']}
        style={
          {
            '--grid-template-columns': gridTemplateColumns,
            '--padding-horizontal': `${SIDE_PADDING}px`,
          } as React.CSSProperties
        }
      >
        {hasLeft && (
          <div
            className={`${styles['recipe-node-io__column']} ${styles['recipe-node-io__column--left']}`}
          >
            {leftHandles.map((refVal, i) => {
              const info = leftProxyInfos[i];
              return (
                <PortSummaryRect
                  key={`left-${refVal.index}`}
                  refVal={refVal}
                  nodeId={nodeId}
                  width={leftWidth}
                  label={info.label}
                  totalQty={info.rate}
                  onClick={(ref) =>
                    handleGroupRectClick(ref, nodeId, inputProxyHandleIds, outputProxyHandleIds)
                  }
                />
              );
            })}
          </div>
        )}

        {hasLeft && hasRight && <div />}

        {hasRight && (
          <div
            className={`${styles['recipe-node-io__column']} ${styles['recipe-node-io__column--right']}`}
          >
            {rightHandles.map((refVal, i) => {
              const info = rightProxyInfos[i];
              return (
                <PortSummaryRect
                  key={`right-${refVal.index}`}
                  refVal={refVal}
                  nodeId={nodeId}
                  width={rightWidth}
                  label={info.label}
                  totalQty={info.rate}
                  onClick={(ref) =>
                    handleGroupRectClick(ref, nodeId, inputProxyHandleIds, outputProxyHandleIds)
                  }
                />
              );
            })}
          </div>
        )}
      </div>

      <div className={styles['recipe-node-io__handles']}>
        {leftHandles.map((refVal, i) => {
          const verticalOffset = ((maxCount - leftCount) * (RECT_HEIGHT + RECT_GAP)) / 2;
          const top = 17 + verticalOffset + i * (RECT_HEIGHT + RECT_GAP) + RECT_HEIGHT / 2;
          const info = leftProxyInfos[i];

          return (
            <GroupNodeIOHandle
              key={`L-${refVal.index}`}
              refVal={refVal}
              nodeId={nodeId}
              isFlipped={info.isFlipped}
              top={top}
              position={Position.Left}
              handleDataType={info.handleDataType}
              onSquareClick={handleGroupSquareClick}
              onDoubleClick={(ref) =>
                handleGroupDoubleClick(ref, nodeId, inputProxyHandleIds, outputProxyHandleIds)
              }
            />
          );
        })}

        {rightHandles.map((refVal, i) => {
          const verticalOffset = ((maxCount - rightCount) * (RECT_HEIGHT + RECT_GAP)) / 2;
          const top = 17 + verticalOffset + i * (RECT_HEIGHT + RECT_GAP) + RECT_HEIGHT / 2;
          const info = rightProxyInfos[i];

          return (
            <GroupNodeIOHandle
              key={`R-${refVal.index}`}
              refVal={refVal}
              nodeId={nodeId}
              isFlipped={info.isFlipped}
              top={top}
              position={Position.Right}
              handleDataType={info.handleDataType}
              onSquareClick={handleGroupSquareClick}
              onDoubleClick={(ref) =>
                handleGroupDoubleClick(ref, nodeId, inputProxyHandleIds, outputProxyHandleIds)
              }
            />
          );
        })}
      </div>
    </div>
  );
}
