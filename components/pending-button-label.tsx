import { Spinner } from "@/components/ui/spinner";

const PendingButtonLabel = ({
  pending,
  label,
}: {
  pending: boolean;
  label: string;
}) => {
  return (
    <>
      <span className={pending ? "invisible" : undefined}>{label}</span>
      {pending ? (
        <Spinner className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
      ) : null}
    </>
  );
};

export { PendingButtonLabel };
