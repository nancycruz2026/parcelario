export function friendlyError(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : '';
  if (
    /importing a module script failed|failed to fetch dynamically imported module|error loading dynamically imported module|failed to load module script/i.test(
      message,
    )
  ) {
    return 'No pude cargar el reconocimiento de texto. Si aparece un aviso de versión nueva, tócalo para actualizar. Si no, cierra Parcelario por completo y ábrelo de nuevo con internet.';
  }
  if (/failed to fetch|networkerror|load failed|worker|wasm|tesseract/i.test(message)) {
    return 'No pude preparar el reconocimiento en español. Conéctate a internet la primera vez y vuelve a intentar.';
  }
  if (message.startsWith('No ') || message.startsWith('Este ') || message.startsWith('Ese ')) return message;
  return fallback;
}
