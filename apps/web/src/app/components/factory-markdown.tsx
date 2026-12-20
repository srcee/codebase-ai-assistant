import { Code, List, Stack, Text, Title } from '@mantine/core';
import { Fragment } from 'react';
import { parseInline, parseMarkdown } from '../utils/parse-markdown';

function Inline({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((segment, index) => (
        <Fragment key={index}>
          {segment.kind === 'code' ? (
            <Code>{segment.text}</Code>
          ) : segment.kind === 'bold' ? (
            <strong>{segment.text}</strong>
          ) : (
            segment.text
          )}
        </Fragment>
      ))}
    </>
  );
}

/** Renders artifact markdown as React elements; nothing is injected as HTML. */
export function FactoryMarkdown({ source }: { source: string }) {
  return (
    <Stack gap="xs">
      {parseMarkdown(source).map((block, index) => {
        if (block.kind === 'heading') {
          return (
            <Title key={index} order={block.level} size="h5">
              <Inline text={block.text} />
            </Title>
          );
        }
        if (block.kind === 'list') {
          return (
            <List key={index} size="sm" spacing={2}>
              {block.items.map((item, itemIndex) => (
                <List.Item key={itemIndex}>
                  <Inline text={item} />
                </List.Item>
              ))}
            </List>
          );
        }
        if (block.kind === 'code') {
          return (
            <Code
              key={index}
              block
              style={{ maxHeight: 360, overflow: 'auto' }}
            >
              {block.text}
            </Code>
          );
        }
        return (
          <Text key={index} size="sm">
            <Inline text={block.text} />
          </Text>
        );
      })}
    </Stack>
  );
}
