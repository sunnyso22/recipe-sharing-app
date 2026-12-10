import { cn } from "@/lib/utils";

const RecipeImage = ({
  src,
  alt,
  loading,
  className,
}: {
  src: string;
  alt: string;
  loading?: "eager" | "lazy";
  className?: string;
}) => {
  return (
    <div className={cn("aspect-3/2 overflow-hidden", className)}>
      {/* The src is this app's recipe image route, or a local preview. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        className="h-full w-full object-cover"
        {...(loading ? { loading } : {})}
      />
    </div>
  );
};

export { RecipeImage };
